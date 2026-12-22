package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.LoginRequest;
import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.services.auth.JwtService;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CachedUserLookupService cachedUserLookupService;
    private final UserSessionService userSessionService;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            CachedUserLookupService cachedUserLookupService,
            UserSessionService userSessionService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.cachedUserLookupService = cachedUserLookupService;
        this.userSessionService = userSessionService;
    }

    public UserResponse register(RegisterRequest request) {
        return registerWithRole(request, Role.USER);
    }

    public UserResponse registerMentor(RegisterRequest request) {
        return registerWithRole(request, Role.MENTOR);
    }

    private UserResponse registerWithRole(RegisterRequest request, Role role) {

        String email = request.email().trim().toLowerCase(Locale.ROOT);

        if (userRepository.existsByEmail(email)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Email already registered"
            );
        }

        User user = new User();

        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setFullName(request.fullName().trim());
        user.setRole(role);
        user.setStatus(UserStatus.ACTIVE);

        User savedUser;
        try {
            savedUser = userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Email already registered",
                    ex
            );
        }
        cachedUserLookupService.evictUser(savedUser.getEmail());

        return new UserResponse(
                savedUser.getId(),
                savedUser.getEmail(),
                savedUser.getFullName(),
                savedUser.getUsername(),
                savedUser.getRole()
        );
    }

    public AuthResponse login(LoginRequest request, String userAgent, String ipAddress) {
        return loginWithExpectedRole(request, userAgent, ipAddress, Role.USER);
    }

    public AuthResponse loginMentor(LoginRequest request, String userAgent, String ipAddress) {
        return loginWithExpectedRole(request, userAgent, ipAddress, Role.MENTOR);
    }

    private AuthResponse loginWithExpectedRole(
            LoginRequest request,
            String userAgent,
            String ipAddress,
            Role expectedRole
    ) {

        String email = request.email().trim().toLowerCase(Locale.ROOT);

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "Invalid email or password"
                ));

        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Invalid email or password"
            );
        }

        if (user.getRole() != expectedRole) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    expectedRole == Role.MENTOR
                            ? "Mentor account required for this login endpoint"
                            : "Please use the mentor login endpoint"
            );
        }

        if (user.getPasswordHash() == null) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "This account uses GitHub login. Please continue with GitHub."
            );
        }

        if (!passwordEncoder.matches(
                request.password(),
                user.getPasswordHash()
        )) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Incorrect password"
            );
        }

        UserSessionService.CreatedSession createdSession =
                userSessionService.createSession(user, userAgent, ipAddress);

        String accessToken = jwtService.generateAccessToken(user, createdSession.sessionId());

        UserResponse userResponse = new UserResponse(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getUsername(),
                user.getRole()
        );

        return new AuthResponse(
                accessToken,
                createdSession.rawRefreshToken(),
                "Bearer",
                userResponse
        );
    }
}
