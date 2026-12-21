<#
.SYNOPSIS
    Automated launcher for the octoByte AI Upskilling Platform backend stack.
    1. Starts Docker infrastructure (Redis :6379, Kafka :9092, Kafka UI :8085).
    2. Starts Node.js microservices (revision-roadmap-service, github-verification-service).
    3. Starts the Spring Boot Gateway (gateway/ on :8080).
    4. Opens a Cloudflare Quick Tunnel for the Gateway and prints the final public URL.

.PARAMETER Test
    Verifies the public Gateway tunnel (/api/health) and exits cleanly.

.PARAMETER StopDockerOnExit
    Also stops docker-compose containers when the script exits.
#>

param(
    [switch]$Test,
    [switch]$StopDockerOnExit
)

$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot
$LogDir = Join-Path $ProjectRoot ".logs"

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$RevOutLog = Join-Path $LogDir "revision-roadmap-service.log"
$RevErrLog = Join-Path $LogDir "revision-roadmap-service-error.log"
$GhOutLog = Join-Path $LogDir "github-verification-service.log"
$GhErrLog = Join-Path $LogDir "github-verification-service-error.log"
$BackendOutLog = Join-Path $LogDir "backend.log"
$BackendErrLog = Join-Path $LogDir "backend-error.log"
$TunnelOutLog = Join-Path $LogDir "backend-tunnel.log"
$TunnelErrLog = Join-Path $LogDir "backend-tunnel-error.log"
$TunnelUrlFile = Join-Path $LogDir "gateway-tunnel-url.txt"

$AllLogs = @(
    $RevOutLog, $RevErrLog,
    $GhOutLog, $GhErrLog,
    $BackendOutLog, $BackendErrLog,
    $TunnelOutLog, $TunnelErrLog,
    $TunnelUrlFile
)

foreach ($log in $AllLogs) {
    if (Test-Path $log) { Remove-Item $log -Force -ErrorAction SilentlyContinue }
}

$StartedProcesses = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()

function Get-EnvValue {
    param(
        [string]$EnvFile,
        [string]$Key,
        [string]$DefaultValue
    )
    if (Test-Path $EnvFile) {
        $lines = Get-Content $EnvFile -ErrorAction SilentlyContinue
        foreach ($line in $lines) {
            if ($line -match "^\s*$([regex]::Escape($Key))\s*=\s*(.+?)\s*$") {
                $val = $matches[1].Trim().Trim('"').Trim("'")
                if ($val) { return $val }
            }
        }
    }
    return $DefaultValue
}

function Get-LogTail {
    param([string[]]$Files, [int]$Lines = 15)
    $chunks = [System.Collections.Generic.List[string]]::new()
    foreach ($f in $Files) {
        if ($f -and (Test-Path $f)) {
            $tail = Get-Content $f -Tail $Lines -ErrorAction SilentlyContinue
            if ($tail) {
                $chunks.Add("--- $f ---")
                $chunks.Add(($tail -join "`n"))
            }
        }
    }
    return ($chunks -join "`n")
}

function Stop-PortListener {
    param([int]$Port)
    try {
        $netstat = netstat -ano | Select-String ":$Port\s+.*LISTENING\s+(\d+)"
        $killed = @{}
        foreach ($match in $netstat) {
            if ($match.Line -match ":$Port\s+.*LISTENING\s+(\d+)") {
                $pidToKill = $matches[1]
                if ($pidToKill -and $pidToKill -ne "0" -and $pidToKill -ne "$PID" -and -not $killed.ContainsKey($pidToKill)) {
                    $killed[$pidToKill] = $true
                    Write-Host "[Cleanup] Port $Port is occupied by PID $pidToKill. Terminating..." -ForegroundColor Yellow
                    Start-Process -FilePath "taskkill" -ArgumentList "/PID", $pidToKill, "/T", "/F" -NoNewWindow -Wait -ErrorAction SilentlyContinue | Out-Null
                }
            }
        }
        if ($killed.Count -gt 0) {
            Start-Sleep -Seconds 1
        }
    } catch {}
}

function Stop-LingeringProcesses {
    param([int[]]$Ports)
    foreach ($port in $Ports) {
        Stop-PortListener -Port $port
    }
    Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue | ForEach-Object {
        try {
            Write-Host "[Cleanup] Terminating previous cloudflared process (PID $($_.Id))..." -ForegroundColor Yellow
            Start-Process -FilePath "taskkill" -ArgumentList "/PID", $_.Id, "/T", "/F" -NoNewWindow -Wait -ErrorAction SilentlyContinue | Out-Null
        } catch {}
    }
}

function Stop-AllProcesses {
    Write-Host "`n[Stopping] Terminating background services, gateway, and tunnel..." -ForegroundColor Yellow
    foreach ($proc in $StartedProcesses) {
        if ($proc -and -not $proc.HasExited) {
            try {
                Start-Process -FilePath "taskkill" -ArgumentList "/PID", $proc.Id, "/T", "/F" -NoNewWindow -Wait -ErrorAction SilentlyContinue | Out-Null
            } catch {
                try { $proc.Kill() } catch {}
            }
        }
    }
    if ($StopDockerOnExit) {
        Write-Host "[Stopping] Stopping Docker Compose containers..." -ForegroundColor Yellow
        Push-Location $ProjectRoot
        try {
            & docker compose down | Out-Null
        } catch {} finally {
            Pop-Location
        }
    }
    Write-Host "[Stopped] All started processes have been shut down." -ForegroundColor Green
}

function Wait-ForTcpPort {
    param(
        [string]$HostName = "127.0.0.1",
        [int]$Port,
        [string]$Name,
        [int]$TimeoutSeconds = 60
    )
    $startTime = [System.DateTime]::UtcNow
    Write-Host "[Docker] Waiting for $Name on ${HostName}:${Port}..." -ForegroundColor Cyan
    while (([System.DateTime]::UtcNow - $startTime).TotalSeconds -lt $TimeoutSeconds) {
        $client = $null
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $async = $client.BeginConnect($HostName, $Port, $null, $null)
            if ($async.AsyncWaitHandle.WaitOne(1000, $false) -and $client.Connected) {
                $client.EndConnect($async)
                Write-Host "[Docker] $Name is listening on port $Port." -ForegroundColor Green
                return
            }
        } catch {} finally {
            if ($client) { $client.Dispose() }
        }
        Start-Sleep -Seconds 1
    }
    throw "Timed out waiting for $Name on ${HostName}:${Port}."
}

function Wait-ForHttp {
    param(
        [string]$Url,
        [string]$Name,
        [System.Diagnostics.Process]$Process = $null,
        [string[]]$LogFiles = @(),
        [int]$TimeoutSeconds = 120
    )
    $startTime = [System.DateTime]::UtcNow
    Write-Host "[Health] Waiting for $Name at $Url..." -ForegroundColor Cyan

    $probeUrls = [System.Collections.Generic.List[string]]::new()
    if ($Url -match "localhost") {
        $probeUrls.Add(($Url -replace "localhost", "127.0.0.1"))
        $probeUrls.Add(($Url -replace "localhost", "[::1]"))
    } elseif ($Url -match "127\.0\.0\.1") {
        $probeUrls.Add($Url)
        $probeUrls.Add(($Url -replace "127\.0\.0\.1", "[::1]"))
    } else {
        $probeUrls.Add($Url)
    }

    while (([System.DateTime]::UtcNow - $startTime).TotalSeconds -lt $TimeoutSeconds) {
        if ($Process -and $Process.HasExited) {
            $tail = Get-LogTail -Files $LogFiles
            throw "$Name exited unexpectedly (exit code $($Process.ExitCode)).`n$tail"
        }

        foreach ($pUrl in $probeUrls) {
            try {
                $res = Invoke-WebRequest -Uri $pUrl -Method Get -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
                if ($res.StatusCode -ge 200 -and $res.StatusCode -lt 400) {
                    Write-Host "[Health] $Name is live (HTTP $($res.StatusCode))." -ForegroundColor Green
                    return
                }
            } catch {
                if ($_.Exception.Response) {
                    $code = [int]$_.Exception.Response.StatusCode
                    if ($code -ge 200 -and $code -lt 400) {
                        Write-Host "[Health] $Name is live (HTTP $code)." -ForegroundColor Green
                        return
                    }
                }
            }
        }
        Start-Sleep -Seconds 1
    }
    $tail = Get-LogTail -Files $LogFiles
    throw "Timed out waiting for $Name at $Url.`n$tail"
}

function Wait-ForTunnelUrl {
    param(
        [string[]]$LogFiles,
        [string]$Name,
        [System.Diagnostics.Process]$Process = $null,
        [int]$TimeoutSeconds = 60
    )
    $startTime = [System.DateTime]::UtcNow
    $pattern = 'https://[a-zA-Z0-9-]+\.trycloudflare\.com'
    Write-Host "[Tunnel] Waiting for $Name Cloudflare tunnel URL..." -ForegroundColor Cyan

    $tunnelUrl = $null

    while (([System.DateTime]::UtcNow - $startTime).TotalSeconds -lt $TimeoutSeconds) {
        if ($Process -and $Process.HasExited) {
            $tail = Get-LogTail -Files $LogFiles
            throw "$Name tunnel exited unexpectedly (exit code $($Process.ExitCode)).`n$tail"
        }

        foreach ($file in $LogFiles) {
            if (Test-Path $file) {
                $lines = Get-Content $file -ErrorAction SilentlyContinue
                if (-not $tunnelUrl) {
                    foreach ($line in $lines) {
                        if ($line -match $pattern) {
                            $tunnelUrl = $matches[0].Trim()
                            break
                        }
                    }
                }
                if ($tunnelUrl) {
                    $hasRegistered = $lines | Select-String -Pattern "Registered tunnel connection"
                    if ($hasRegistered) {
                        Write-Host "[Tunnel] $Name tunnel connected: $tunnelUrl" -ForegroundColor Green
                        return $tunnelUrl
                    }
                }
            }
        }
        Start-Sleep -Milliseconds 800
    }

    if ($tunnelUrl) {
        Write-Host "[Tunnel] $Name tunnel URL obtained: $tunnelUrl" -ForegroundColor Green
        return $tunnelUrl
    }
    $tail = Get-LogTail -Files $LogFiles
    throw "Timed out waiting for $Name Cloudflare tunnel URL.`n$tail"
}

function Ensure-NodeModules {
    param([string]$ServiceDir, [string]$ServiceName)
    $nm = Join-Path $ServiceDir "node_modules"
    if (-not (Test-Path $nm)) {
        Write-Host "[Setup] Installing npm dependencies for $ServiceName..." -ForegroundColor Yellow
        Push-Location $ServiceDir
        try {
            & npm.cmd install
            if ($LASTEXITCODE -ne 0) {
                throw "npm install failed for $ServiceName (exit code $LASTEXITCODE)."
            }
        } finally {
            Pop-Location
        }
    }
}

try {
    Write-Host "==========================================================" -ForegroundColor Magenta
    Write-Host "   octoByte Platform - Full Backend & Tunnel Launcher" -ForegroundColor Magenta
    Write-Host "==========================================================" -ForegroundColor Magenta

    # 0. Check required tools & env files
    foreach ($cmd in @("docker", "node", "cloudflared", "java")) {
        if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
            throw "Required tool '$cmd' was not found in PATH."
        }
    }

    & docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "Docker daemon is not running. Please start Docker Desktop and try again."
    }

    $gatewayDir = Join-Path $ProjectRoot "gateway"
    $revDir = Join-Path $ProjectRoot "services\revision-roadmap-service"
    $ghDir = Join-Path $ProjectRoot "services\github-verification-service"

    $gatewayEnv = Join-Path $gatewayDir "src\main\resources\.env"
    $revEnv = Join-Path $revDir ".env"
    $ghEnv = Join-Path $ghDir ".env"

    foreach ($envPair in @(
        @{ Name = "gateway"; Path = $gatewayEnv; Example = (Join-Path $gatewayDir "src\main\resources\.env.example") },
        @{ Name = "revision-roadmap-service"; Path = $revEnv; Example = (Join-Path $revDir ".env.example") },
        @{ Name = "github-verification-service"; Path = $ghEnv; Example = (Join-Path $ghDir ".env.example") }
    )) {
        if (-not (Test-Path $envPair.Path)) {
            throw "Missing .env for $($envPair.Name) at $($envPair.Path). Copy from $($envPair.Example) and configure it first."
        }
    }

    $revPort = [int](Get-EnvValue -EnvFile $revEnv -Key "PORT" -DefaultValue "3000")
    $ghPort = [int](Get-EnvValue -EnvFile $ghEnv -Key "PORT" -DefaultValue "3002")
    $gatewayPort = [int](Get-EnvValue -EnvFile $gatewayEnv -Key "SERVER_PORT" -DefaultValue "8080")

    Ensure-NodeModules -ServiceDir $revDir -ServiceName "revision-roadmap-service"
    Ensure-NodeModules -ServiceDir $ghDir -ServiceName "github-verification-service"

    Stop-LingeringProcesses -Ports @($revPort, $ghPort, $gatewayPort)

    # 1. Start Docker Compose (Redis + Kafka + Kafka UI)
    Write-Host "`n[1/5] Starting Docker services (Redis, Kafka, Kafka UI)..." -ForegroundColor Yellow
    Push-Location $ProjectRoot
    try {
        & docker compose up -d
        if ($LASTEXITCODE -ne 0) {
            throw "docker compose up -d failed with exit code $LASTEXITCODE."
        }
    } finally {
        Pop-Location
    }

    Wait-ForTcpPort -Port 6379 -Name "Redis" -TimeoutSeconds 60
    Wait-ForTcpPort -Port 9092 -Name "Apache Kafka" -TimeoutSeconds 90
    Start-Sleep -Seconds 2

    # 2. Start revision-roadmap-service
    Write-Host "`n[2/5] Starting revision-roadmap-service (port $revPort)..." -ForegroundColor Yellow
    $revProc = Start-Process -FilePath "node" `
        -ArgumentList "src/app.js" `
        -WorkingDirectory $revDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $RevOutLog `
        -RedirectStandardError $RevErrLog `
        -PassThru
    $StartedProcesses.Add($revProc)

    Wait-ForHttp -Url "http://127.0.0.1:$revPort/" -Name "revision-roadmap-service" -Process $revProc -LogFiles @($RevErrLog, $RevOutLog) -TimeoutSeconds 60

    # 3. Start github-verification-service
    Write-Host "`n[3/5] Starting github-verification-service (port $ghPort)..." -ForegroundColor Yellow
    $ghProc = Start-Process -FilePath "node" `
        -ArgumentList "src/app.js" `
        -WorkingDirectory $ghDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $GhOutLog `
        -RedirectStandardError $GhErrLog `
        -PassThru
    $StartedProcesses.Add($ghProc)

    Wait-ForHttp -Url "http://127.0.0.1:$ghPort/" -Name "github-verification-service" -Process $ghProc -LogFiles @($GhErrLog, $GhOutLog) -TimeoutSeconds 60

    # 4. Start Spring Boot Gateway
    Write-Host "`n[4/5] Starting Spring Boot Gateway (port $gatewayPort)..." -ForegroundColor Yellow
    $mvnwCmd = Join-Path $gatewayDir "mvnw.cmd"
    $backendProc = Start-Process -FilePath $mvnwCmd `
        -ArgumentList "spring-boot:run" `
        -WorkingDirectory $gatewayDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $BackendOutLog `
        -RedirectStandardError $BackendErrLog `
        -PassThru
    $StartedProcesses.Add($backendProc)

    Wait-ForHttp -Url "http://127.0.0.1:$gatewayPort/api/health" -Name "Spring Boot Gateway" -Process $backendProc -LogFiles @($BackendErrLog, $BackendOutLog) -TimeoutSeconds 180

    # 5. Tunnel the Gateway via Cloudflare
    Write-Host "`n[5/5] Creating Cloudflare tunnel for Gateway (port $gatewayPort)..." -ForegroundColor Yellow
    $tunnelProc = Start-Process -FilePath "cloudflared" `
        -ArgumentList "tunnel", "--url", "http://127.0.0.1:$gatewayPort" `
        -WindowStyle Hidden `
        -RedirectStandardOutput $TunnelOutLog `
        -RedirectStandardError $TunnelErrLog `
        -PassThru
    $StartedProcesses.Add($tunnelProc)

    $gatewayTunnelUrl = Wait-ForTunnelUrl -LogFiles @($TunnelErrLog, $TunnelOutLog) -Name "Gateway" -Process $tunnelProc -TimeoutSeconds 60
    Set-Content -Path $TunnelUrlFile -Value $gatewayTunnelUrl -Force

    # Summary Banner
    Write-Host "`n============================================================================" -ForegroundColor Green
    Write-Host "                 OCTOBYTE BACKEND STACK IS LIVE!" -ForegroundColor Green
    Write-Host "============================================================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "  [FINAL GATEWAY URL]            : $gatewayTunnelUrl" -ForegroundColor Yellow
    Write-Host "   Health Check                  : $gatewayTunnelUrl/api/health" -ForegroundColor Gray
    Write-Host "   Swagger UI                    : $gatewayTunnelUrl/swagger-ui.html" -ForegroundColor Gray
    Write-Host ""
    Write-Host "  [LOCAL SERVICES]" -ForegroundColor Cyan
    Write-Host "   Gateway (Spring Boot)         : http://localhost:$gatewayPort" -ForegroundColor Gray
    Write-Host "   revision-roadmap-service      : http://localhost:$revPort" -ForegroundColor Gray
    Write-Host "   github-verification-service   : http://localhost:$ghPort" -ForegroundColor Gray
    Write-Host "   Redis                         : localhost:6379" -ForegroundColor Gray
    Write-Host "   Apache Kafka                  : localhost:9092" -ForegroundColor Gray
    Write-Host "   Kafka UI                      : http://localhost:8085" -ForegroundColor Gray
    Write-Host ""
    Write-Host "  Logs & URL saved in            : $LogDir" -ForegroundColor DarkGray
    Write-Host "  Press [Ctrl+C] to stop microservices, gateway, and tunnel." -ForegroundColor White
    Write-Host "============================================================================" -ForegroundColor Green

    if ($Test) {
        Write-Host "`n[Test Mode] Verifying public Gateway tunnel endpoint..." -ForegroundColor Cyan
        Start-Sleep -Seconds 3
        $verified = $false
        for ($i = 1; $i -le 15; $i++) {
            try {
                Clear-DnsClientCache -ErrorAction SilentlyContinue
                $res = Invoke-WebRequest -Uri "$gatewayTunnelUrl/api/health" -Method Get -TimeoutSec 10 -UseBasicParsing -ErrorAction Stop
                if ($res.StatusCode -eq 200) {
                    Write-Host "[Test Mode] Gateway tunnel verified: HTTP $($res.StatusCode) - $($res.Content.Trim())" -ForegroundColor Green
                    $verified = $true
                    break
                }
            } catch {
                Write-Host "[Test Mode] Probe attempt $i waiting for DNS propagation..." -ForegroundColor DarkGray
                Start-Sleep -Seconds 3
            }
        }
        if (-not $verified) {
            throw "Gateway public tunnel failed health verification."
        }
        Write-Host "[Test Mode] ALL CHECKS PASSED!" -ForegroundColor Green
        return
    }

    while ($true) {
        if ($revProc.HasExited) {
            throw "revision-roadmap-service exited unexpectedly (code $($revProc.ExitCode)). Check $RevErrLog"
        }
        if ($ghProc.HasExited) {
            throw "github-verification-service exited unexpectedly (code $($ghProc.ExitCode)). Check $GhErrLog"
        }
        if ($backendProc.HasExited) {
            throw "Spring Boot Gateway exited unexpectedly (code $($backendProc.ExitCode)). Check $BackendErrLog"
        }
        if ($tunnelProc.HasExited) {
            throw "Cloudflare tunnel exited unexpectedly (code $($tunnelProc.ExitCode)). Check $TunnelErrLog"
        }
        Start-Sleep -Seconds 2
    }
}
catch {
    Write-Host "`n[Error] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Stop-AllProcesses
}
