package com.aiupskillingplatform.controllers.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.ChangePasswordRequest;
import com.aiupskillingplatform.dto.auth.ForgotPasswordRequest;
import com.aiupskillingplatform.dto.auth.LoginRequest;
import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.RegisterResponse;
import com.aiupskillingplatform.dto.auth.ResendVerificationRequest;
import com.aiupskillingplatform.dto.auth.ResetPasswordRequest;
import com.aiupskillingplatform.dto.auth.SessionResponse;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.dto.auth.VerifyEmailRequest;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.JwtAuthenticationFilter;
import com.aiupskillingplatform.services.auth.AuthService;
import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.JwtService;
import com.aiupskillingplatform.services.auth.UserSessionService;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String ACCESS_COOKIE = JwtAuthenticationFilter.ACCESS_COOKIE;
    private static final String REFRESH_COOKIE = "refresh_token";
    private static final String REFRESH_COOKIE_PATH = "/api/auth";

    private final AuthService authService;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final UserSessionService userSessionService;
    private final boolean cookieSecure;

    public AuthController(
            AuthService authService,
            JwtService jwtService,
            UserRepository userRepository,
            UserSessionService userSessionService,
            @Value("${app.cookie.secure:false}") boolean cookieSecure
    ) {
        this.authService = authService;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.userSessionService = userSessionService;
        this.cookieSecure = cookieSecure;
    }

    private ResponseCookie buildAccessCookie(String token, long maxAgeSeconds) {
        return ResponseCookie.from(ACCESS_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .sameSite("Lax")
                .maxAge(maxAgeSeconds)
                .build();
    }

    private ResponseCookie buildRefreshCookie(String token, long maxAgeSeconds) {
        return ResponseCookie.from(REFRESH_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .path(REFRESH_COOKIE_PATH)
                .sameSite("Lax")
                .maxAge(maxAgeSeconds)
                .build();
    }

    private UserResponse toUserResponse(User user) {
        Role defaultActive = user.hasRole(Role.USER) ? Role.USER : user.resolvePrimaryRole();
        return new UserResponse(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getUsername(),
                user.resolvePrimaryRole(),
                defaultActive,
                user.getEffectiveRoles()
        );
    }

    @GetMapping("/csrf")
    public ResponseEntity<Void> csrf() {
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/register")
    public ResponseEntity<RegisterResponse> register(
            @Valid @RequestBody RegisterRequest request
    ) {
        RegisterResponse response = authService.register(request);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(response);
    }

    @PostMapping("/mentor/register")
    public ResponseEntity<RegisterResponse> registerMentor(
            @Valid @RequestBody RegisterRequest request
    ) {
        RegisterResponse response = authService.registerMentor(request);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(response);
    }

    @PostMapping("/verify-email")
    public ResponseEntity<UserResponse> verifyEmail(
            @Valid @RequestBody VerifyEmailRequest request,
            HttpServletRequest httpRequest
    ) {
        AuthResponse response = authService.verifyEmail(
                request,
                extractUserAgent(httpRequest),
                extractClientIp(httpRequest)
        );
        return buildLoginResponse(response);
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<Map<String, String>> resendVerification(
            @Valid @RequestBody ResendVerificationRequest request
    ) {
        authService.resendVerificationOtp(request.email());
        return ResponseEntity.ok(Map.of(
                "message", "If an unverified account exists for this email, a verification code has been sent."
        ));
    }

    @PostMapping("/password/forgot")
    public ResponseEntity<Map<String, String>> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest request
    ) {
        authService.requestPasswordReset(request.email());
        return ResponseEntity.ok(Map.of(
                "message", "If an eligible account exists for this email, a password reset code has been sent."
        ));
    }

    @PostMapping("/password/reset")
    public ResponseEntity<Map<String, String>> resetPassword(
            @Valid @RequestBody ResetPasswordRequest request
    ) {
        authService.resetPassword(request);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                .body(Map.of(
                        "message", "Password has been reset successfully."
                ));
    }

    @PostMapping("/password/change")
    public ResponseEntity<Map<String, String>> changePassword(
            @Valid @RequestBody ChangePasswordRequest request,
            Authentication authentication
    ) {
        User user = requireAuthenticatedUser(authentication);
        authService.changePassword(user.getEmail(), request);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                .body(Map.of(
                        "message", "Password updated successfully. Please log in again."
                ));
    }

    @PostMapping("/login")
    public ResponseEntity<UserResponse> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest
    ) {
        AuthResponse response = authService.login(
                request,
                extractUserAgent(httpRequest),
                extractClientIp(httpRequest)
        );
        return buildLoginResponse(response);
    }

    @PostMapping("/mentor/login")
    public ResponseEntity<UserResponse> loginMentor(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest
    ) {
        AuthResponse response = authService.loginMentor(
                request,
                extractUserAgent(httpRequest),
                extractClientIp(httpRequest)
        );
        return buildLoginResponse(response);
    }

    private ResponseEntity<UserResponse> buildLoginResponse(AuthResponse response) {
        ResponseCookie accessCookie = buildAccessCookie(
                response.accessToken(),
                jwtService.getExpirationSeconds()
        );
        ResponseCookie refreshCookie = buildRefreshCookie(
                response.refreshToken(),
                userSessionService.getRefreshExpirationSeconds()
        );

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
                .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
                .body(response.user());
    }

    @PostMapping("/oauth2/exchange")
    public ResponseEntity<UserResponse> exchangeGitHubCode(
            @RequestBody Map<String, String> request,
            HttpServletRequest httpRequest,
            HttpSession session
    ) {
        String code = request.get("code");

        String storedCode = (String) session.getAttribute(
                GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_CODE
        );
        String userIdStr = (String) session.getAttribute(
                GitHubOAuth2SuccessHandler.SESSION_USER_ID
        );
        Long expiry = (Long) session.getAttribute(
                GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_EXPIRY
        );

        if (code == null || storedCode == null || !storedCode.equals(code)) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Invalid authorization code"
            );
        }

        if (expiry == null || Instant.now().toEpochMilli() > expiry) {
            clearOAuthSession(session);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authorization code has expired"
            );
        }

        if (userIdStr == null) {
            clearOAuthSession(session);
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authorization session is invalid"
            );
        }

        clearOAuthSession(session);

        UUID userId;
        try {
            userId = UUID.fromString(userIdStr);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authorization session is invalid"
            );
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User account not found"
                ));

        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "User account is disabled"
            );
        }

        UserSessionService.CreatedSession createdSession = userSessionService.createSession(
                user,
                extractUserAgent(httpRequest),
                extractClientIp(httpRequest)
        );
        String accessToken = jwtService.generateAccessToken(user, createdSession.sessionId());

        ResponseCookie accessCookie = buildAccessCookie(
                accessToken,
                jwtService.getExpirationSeconds()
        );
        ResponseCookie refreshCookie = buildRefreshCookie(
                createdSession.rawRefreshToken(),
                userSessionService.getRefreshExpirationSeconds()
        );

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
                .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
                .body(toUserResponse(user));
    }

    @PostMapping("/refresh")
    public ResponseEntity<UserResponse> refresh(HttpServletRequest request) {
        String rawRefreshToken = extractCookie(request, REFRESH_COOKIE);
        if (rawRefreshToken == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                    .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                    .build();
        }

        UserSessionService.RefreshResult result = userSessionService.rotateRefreshToken(rawRefreshToken);

        return switch (result.outcome()) {
            case SUCCESS -> {
                String newAccessToken = jwtService.generateAccessToken(result.user(), result.sessionId());
                ResponseCookie accessCookie = buildAccessCookie(
                        newAccessToken,
                        jwtService.getExpirationSeconds()
                );
                ResponseCookie refreshCookie = buildRefreshCookie(
                        result.newRawRefreshToken(),
                        userSessionService.getRefreshExpirationSeconds()
                );
                yield ResponseEntity.ok()
                        .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
                        .header(HttpHeaders.SET_COOKIE, refreshCookie.toString())
                        .body(toUserResponse(result.user()));
            }
            case CONCURRENT_CONFLICT -> ResponseEntity.status(HttpStatus.CONFLICT).build();
            case INVALID_CLEAR_COOKIES -> ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                    .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                    .build();
        };
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        UUID sessionId = resolveSessionIdForLogout(request);
        userSessionService.revokeSession(sessionId);

        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                .build();
    }

    @PostMapping("/logout-all")
    public ResponseEntity<Void> logoutAll(Authentication authentication) {
        User user = requireAuthenticatedUser(authentication);
        userSessionService.revokeAllSessions(user.getId());

        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                .build();
    }

    @GetMapping("/sessions")
    public ResponseEntity<List<SessionResponse>> listSessions(
            Authentication authentication,
            HttpServletRequest request
    ) {
        User user = requireAuthenticatedUser(authentication);
        UUID currentSessionId = (UUID) request.getAttribute(JwtAuthenticationFilter.CURRENT_SESSION_ID_ATTR);
        return ResponseEntity.ok(userSessionService.listActiveSessions(user.getId(), currentSessionId));
    }

    @DeleteMapping("/sessions/{sessionId}")
    public ResponseEntity<Void> revokeSession(
            @PathVariable UUID sessionId,
            Authentication authentication,
            HttpServletRequest request
    ) {
        User user = requireAuthenticatedUser(authentication);
        boolean revoked = userSessionService.revokeUserSession(sessionId, user.getId());
        if (!revoked) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Session not found");
        }

        UUID currentSessionId = (UUID) request.getAttribute(JwtAuthenticationFilter.CURRENT_SESSION_ID_ATTR);
        if (sessionId.equals(currentSessionId)) {
            return ResponseEntity.noContent()
                    .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                    .header(HttpHeaders.SET_COOKIE, buildRefreshCookie("", 0).toString())
                    .build();
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> me(Authentication authentication) {
        User user = requireAuthenticatedUser(authentication);
        return ResponseEntity.ok(toUserResponse(user));
    }

    private User requireAuthenticatedUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Not authenticated"
            );
        }

        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User account not found"
                ));
    }

    private UUID resolveSessionIdForLogout(HttpServletRequest request) {
        Object attr = request.getAttribute(JwtAuthenticationFilter.CURRENT_SESSION_ID_ATTR);
        if (attr instanceof UUID sessionId) {
            return sessionId;
        }

        String accessToken = extractCookie(request, ACCESS_COOKIE);
        if (accessToken == null) {
            String authHeader = request.getHeader("Authorization");
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                accessToken = authHeader.substring(7);
            }
        }
        UUID sidFromAccess = jwtService.extractSessionIdAllowExpired(accessToken);
        if (sidFromAccess != null) {
            return sidFromAccess;
        }

        String refreshToken = extractCookie(request, REFRESH_COOKIE);
        return userSessionService.extractSessionIdFromRawRefreshToken(refreshToken);
    }

    private String extractCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                if (value != null && !value.isBlank()) {
                    return value;
                }
            }
        }
        return null;
    }

    private void clearOAuthSession(HttpSession session) {
        session.removeAttribute(GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_CODE);
        session.removeAttribute(GitHubOAuth2SuccessHandler.SESSION_USER_ID);
        session.removeAttribute(GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_EXPIRY);
        try {
            session.invalidate();
        } catch (IllegalStateException ignored) {
            // Session already invalidated
        }
    }

    private String extractUserAgent(HttpServletRequest request) {
        return request.getHeader("User-Agent");
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}