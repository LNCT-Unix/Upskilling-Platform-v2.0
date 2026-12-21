import Docker from "dockerode";
import { PassThrough } from "node:stream";
import { performance } from "node:perf_hooks";

export function createDockerClient() {
  return new Docker(
    process.env.DOCKER_SOCKET
      ? { socketPath: process.env.DOCKER_SOCKET }
      : process.platform === "win32"
        ? { socketPath: "//./pipe/docker_engine" }
        : { socketPath: "/var/run/docker.sock" }
  );
}

const docker = createDockerClient();

const IMAGE = process.env.JAVA_DOCKER_IMAGE || "eclipse-temurin:21-jdk";
const MAX_OUTPUT = 64 * 1024;
const COMPILE_TIMEOUT_SECONDS = 10;
const RUN_TIMEOUT_SECONDS = 3;

/**
 * Ping the Docker daemon to check connectivity.
 * @returns {Promise<boolean>}
 */
export async function pingDocker() {
  await docker.ping();
  return true;
}

/**
 * Extract the public class name from Java source code, ignoring comments.
 * Falls back to "Main" when no top-level public class is declared.
 * @param {string} sourceCode
 * @returns {string}
 */
export function extractJavaClassName(sourceCode) {
  const withoutComments = sourceCode
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, "");

  const match = withoutComments.match(/\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/);
  return match?.[1] || "Main";
}

function appendLimited(current, chunk, state) {
  const remaining = MAX_OUTPUT - Buffer.byteLength(current);

  if (remaining <= 0) {
    state.outputTruncated = true;
    return current;
  }

  if (chunk.length > remaining) {
    state.outputTruncated = true;
    return current + chunk.subarray(0, remaining).toString();
  }

  return current + chunk.toString();
}

async function runCommand(container, command) {
  const exec = await container.exec({
    Cmd: command,
    AttachStdout: true,
    AttachStderr: true,
    AttachStdin: false,
    Tty: false,
    WorkingDir: "/tmp",
    User: "1000:1000"
  });

  const stream = await exec.start({
    hijack: true,
    stdin: false
  });

  let stdout = "";
  let stderr = "";
  const state = { outputTruncated: false };

  const stdoutStream = new PassThrough();
  const stderrStream = new PassThrough();

  stdoutStream.on("data", (chunk) => {
    stdout = appendLimited(stdout, chunk, state);
  });

  stderrStream.on("data", (chunk) => {
    stderr = appendLimited(stderr, chunk, state);
  });

  docker.modem.demuxStream(stream, stdoutStream, stderrStream);

  const stdoutDone = new Promise((resolve) => {
    stdoutStream.once("end", resolve);
  });

  const stderrDone = new Promise((resolve) => {
    stderrStream.once("end", resolve);
  });

  const streamFinished = new Promise((resolve, reject) => {
    stream.once("end", () => {
      stdoutStream.end();
      stderrStream.end();
      resolve();
    });
    stream.once("error", reject);
  });

  await Promise.all([streamFinished, stdoutDone, stderrDone]);

  let inspection = await exec.inspect();
  while (inspection.Running) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    inspection = await exec.inspect();
  }

  return {
    stdout,
    stderr,
    exitCode: inspection.ExitCode,
    outputTruncated: state.outputTruncated
  };
}

function buildResult({ status, phase, stdout, stderr, exitCode, startTime, outputTruncated }) {
  return {
    status,
    phase,
    stdout,
    stderr,
    exitCode,
    executionTimeMs: Math.round(performance.now() - startTime),
    outputTruncated
  };
}

/**
 * Compile and execute Java source code inside an isolated Docker container.
 * @param {string} sourceCode
 * @param {string} [stdin=""]
 * @returns {Promise<{
 *   status: "SUCCESS" | "COMPILATION_ERROR" | "RUNTIME_ERROR" | "TIME_LIMIT_EXCEEDED" | "EXECUTION_ERROR",
 *   phase: "COMPILE" | "EXECUTE" | "SYSTEM",
 *   stdout: string,
 *   stderr: string,
 *   exitCode: number | null,
 *   executionTimeMs: number,
 *   outputTruncated: boolean
 * }>}
 */
export async function executeJava(sourceCode, stdin = "") {
  const startTime = performance.now();
  const className = extractJavaClassName(sourceCode);
  const fileName = `${className}.java`;
  let container;

  try {
    container = await docker.createContainer({
      Image: IMAGE,
      Cmd: ["sh", "-c", "sleep 3600"],
      User: "1000:1000",
      Tty: false,
      HostConfig: {
        NetworkMode: "none",
        ReadonlyRootfs: true,
        Memory: 256 * 1024 * 1024,
        NanoCpus: 1_000_000_000,
        PidsLimit: 64,
        CapDrop: ["ALL"],
        SecurityOpt: ["no-new-privileges:true"],
        Tmpfs: {
          "/tmp": "rw,nosuid,nodev,size=64m,mode=1777"
        }
      }
    });

    await container.start();

    const sourceB64 = Buffer.from(sourceCode, "utf8").toString("base64");
    const writeSource = await runCommand(container, [
      "sh",
      "-c",
      `printf '%s' '${sourceB64}' | base64 -d > /tmp/${fileName}`
    ]);

    if (writeSource.exitCode !== 0) {
      return buildResult({
        status: "EXECUTION_ERROR",
        phase: "SYSTEM",
        stdout: writeSource.stdout,
        stderr: writeSource.stderr || "Failed to write source file.",
        exitCode: writeSource.exitCode,
        startTime,
        outputTruncated: writeSource.outputTruncated
      });
    }

    // Step 1: Compile Java source.
    const compilation = await runCommand(container, [
      "timeout",
      "-k",
      "1s",
      `${COMPILE_TIMEOUT_SECONDS}s`,
      "javac",
      fileName
    ]);

    if (compilation.exitCode !== 0) {
      if (compilation.exitCode === null) {
        return buildResult({
          status: "EXECUTION_ERROR",
          phase: "SYSTEM",
          stdout: compilation.stdout,
          stderr: compilation.stderr || "Compilation exited without an exit code.",
          exitCode: null,
          startTime,
          outputTruncated: compilation.outputTruncated
        });
      }

      const timedOut = compilation.exitCode === 124 || compilation.exitCode === 137;
      return buildResult({
        status: timedOut ? "TIME_LIMIT_EXCEEDED" : "COMPILATION_ERROR",
        phase: "COMPILE",
        stdout: compilation.stdout,
        stderr: compilation.stderr,
        exitCode: compilation.exitCode,
        startTime,
        outputTruncated: compilation.outputTruncated
      });
    }

    // Step 2: Execute compiled Java program.
    const execCmd =
      stdin.length > 0
        ? [
            "sh",
            "-c",
            `printf '%s' '${Buffer.from(stdin, "utf8").toString("base64")}' | base64 -d | timeout -k 1s ${RUN_TIMEOUT_SECONDS}s java -cp /tmp ${className}`
          ]
        : [
            "timeout",
            "-k",
            "1s",
            `${RUN_TIMEOUT_SECONDS}s`,
            "java",
            "-cp",
            "/tmp",
            className
          ];

    const execution = await runCommand(container, execCmd);
    const timedOut = execution.exitCode === 124 || execution.exitCode === 137;

    return buildResult({
      status: timedOut
        ? "TIME_LIMIT_EXCEEDED"
        : execution.exitCode === null
          ? "EXECUTION_ERROR"
          : execution.exitCode === 0
            ? "SUCCESS"
            : "RUNTIME_ERROR",
      phase: execution.exitCode === null ? "SYSTEM" : "EXECUTE",
      stdout: execution.stdout,
      stderr: execution.stderr,
      exitCode: execution.exitCode,
      startTime,
      outputTruncated: execution.outputTruncated
    });
  } catch (error) {
    return buildResult({
      status: "EXECUTION_ERROR",
      phase: "SYSTEM",
      stdout: "",
      stderr: error instanceof Error ? error.message : "Unknown execution error",
      exitCode: null,
      startTime,
      outputTruncated: false
    });
  } finally {
    if (container) {
      try {
        await container.remove({ force: true });
      } catch (error) {
        console.error("Container cleanup failed:", error);
      }
    }
  }
}
