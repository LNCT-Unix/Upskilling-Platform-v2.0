package com.aiupskillingplatform.controllers.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.LoginRequest;
import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.auth.AuthService;
import com.aiupskillingplatform.services.auth.JwtService;

import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final String ACCESS_COOKIE = "access_token";

    private final AuthService authService;
    private final JwtService jwtService;
    private final UserRepository userRepository;

    public AuthController(
            AuthService authService,
            JwtService jwtService,
            UserRepository userRepository
    ) {
        this.authService = authService;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
    }

    // maxAgeSeconds: -1 = session cookie, 0 = delete cookie
    private ResponseCookie buildAccessCookie(String token, long maxAgeSeconds) {
        return ResponseCookie.from(ACCESS_COOKIE, token)
                .httpOnly(true)
                .secure(false)      // set to true in production (HTTPS)
                .path("/")
                .sameSite("Lax")
                .maxAge(maxAgeSeconds)
                .build();
    }

    private UserResponse toUserResponse(User user) {
        return new UserResponse(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getUsername(),
                user.getRole()
        );
    }

    @PostMapping("/register")
    public ResponseEntity<UserResponse> register(
            @Valid @RequestBody RegisterRequest request
    ) {
        UserResponse response = authService.register(request);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(response);
    }

    @PostMapping("/login")
    public ResponseEntity<UserResponse> login(
            @Valid @RequestBody LoginRequest request
    ) {
        AuthResponse response = authService.login(request);

        // adjust accessor names to match your AuthResponse (see note below)
        ResponseCookie cookie = buildAccessCookie(response.accessToken(), -1);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(response.user());
    }

    @PostMapping("/oauth2/exchange")
    public ResponseEntity<UserResponse> exchangeGitHubCode(
            @RequestBody Map<String, String> request,
            HttpSession session
    ) {
        String code = request.get("code");

        String storedCode = (String) session.getAttribute(
                "GITHUB_OAUTH2_EXCHANGE_CODE"
        );

        String accessToken = (String) session.getAttribute(
                "GITHUB_OAUTH2_ACCESS_TOKEN"
        );

        Long expiry = (Long) session.getAttribute(
                "GITHUB_OAUTH2_EXCHANGE_EXPIRY"
        );

        if (code == null || storedCode == null
                || !storedCode.equals(code)) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Invalid authorization code"
            );
        }

        if (expiry == null || Instant.now().toEpochMilli() > expiry) {
            session.removeAttribute("GITHUB_OAUTH2_EXCHANGE_CODE");
            session.removeAttribute("GITHUB_OAUTH2_ACCESS_TOKEN");
            session.removeAttribute("GITHUB_OAUTH2_EXCHANGE_EXPIRY");

            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authorization code has expired"
            );
        }

        if (accessToken == null) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Authorization session is invalid"
            );
        }

        session.removeAttribute("GITHUB_OAUTH2_EXCHANGE_CODE");
        session.removeAttribute("GITHUB_OAUTH2_ACCESS_TOKEN");
        session.removeAttribute("GITHUB_OAUTH2_EXCHANGE_EXPIRY");

        String email = jwtService.extractUsername(accessToken);

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User account not found"
                ));

        ResponseCookie cookie = buildAccessCookie(accessToken, -1);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(toUserResponse(user));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout() {
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, buildAccessCookie("", 0).toString())
                .build();
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> me(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Not authenticated"
            );
        }

        // your filter's principal name is the email (same as jwtService.extractUsername)
        User user = userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User account not found"
                ));

        return ResponseEntity.ok(toUserResponse(user));
    }
}