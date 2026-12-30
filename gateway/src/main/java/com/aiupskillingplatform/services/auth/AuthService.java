package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.ChangePasswordRequest;
import com.aiupskillingplatform.dto.auth.LoginRequest;
import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.RegisterResponse;
import com.aiupskillingplatform.dto.auth.ResetPasswordRequest;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.dto.auth.VerifyEmailRequest;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.OtpPurpose;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.services.mentor.MentorService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Locale;
import java.util.Optional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CachedUserLookupService cachedUserLookupService;
    private final UserSessionService userSessionService;
    private final OtpService otpService;
    private final MentorService mentorService;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            CachedUserLookupService cachedUserLookupService,
            UserSessionService userSessionService,
            OtpService otpService
    ) {
        this(userRepository, passwordEncoder, jwtService, cachedUserLookupService, userSessionService, otpService, null);
    }

    @Autowired
    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            CachedUserLookupService cachedUserLookupService,
            UserSessionService userSessionService,
            OtpService otpService,
            MentorService mentorService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.cachedUserLookupService = cachedUserLookupService;
        this.userSessionService = userSessionService;
        this.otpService = otpService;
        this.mentorService = mentorService;
    }

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        return registerWithRole(request, Role.USER);
    }

    @Transactional
    public RegisterResponse registerMentor(RegisterRequest request) {
        return registerWithRole(request, Role.MENTOR);
    }

    private RegisterResponse registerWithRole(RegisterRequest request, Role role) {
        String email = normalizeEmail(request.email());

        Optional<User> existingOpt = userRepository.findByEmail(email);
        if (existingOpt.isPresent()) {
            User existing = existingOpt.get();
            // Never allow unauthenticated registration to modify, claim, or enumerate existing verified accounts.
            if (existing.isEmailVerified()
                    || existing.getStatus() != UserStatus.ACTIVE
                    || !existing.hasRole(role)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "An account with this email already exists. Please log in instead."
                );
            }

            otpService.sendOtp(existing.getEmail(), OtpPurpose.EMAIL_VERIFICATION);
            return toRegisterResponse(
                    existing,
                    role,
                    true,
                    "Registration pending verification. A verification code has been sent to your email."
            );
        }

        User user = new User();
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setFullName(request.fullName().trim());
        user.setRole(role);
        user.setStatus(UserStatus.ACTIVE);
        user.setEmailVerified(false);

        User savedUser;
        try {
            savedUser = userRepository.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            if (isEmailUniqueViolation(ex)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT,
                        "An account with this email already exists. Please log in instead.",
                        ex
                );
            }
            throw ex;
        }
        cachedUserLookupService.evictUser(savedUser.getEmail());
        otpService.sendOtp(savedUser.getEmail(), OtpPurpose.EMAIL_VERIFICATION);

        return toRegisterResponse(
                savedUser,
                role,
                true,
                "Registration successful. Please verify your email using the verification code sent to your inbox."
        );
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public AuthResponse verifyEmail(VerifyEmailRequest request, String userAgent, String ipAddress) {
        String email = normalizeEmail(request.email());

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Invalid or expired verification code"
                ));

        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid or expired verification code"
            );
        }

        otpService.verifyOtp(email, OtpPurpose.EMAIL_VERIFICATION, request.code());

        if (!user.isEmailVerified()) {
            user.setEmailVerified(true);
            user.setUpdatedAt(Instant.now());
            user = userRepository.saveAndFlush(user);
            cachedUserLookupService.evictUser(email);
        }

        if (user.hasRole(Role.MENTOR) && mentorService != null) {
            mentorService.ensureProfileExists(user);
        }

        return createAuthResponse(user, userAgent, ipAddress);
    }

    public void resendVerificationOtp(String rawEmail) {
        String email = normalizeEmail(rawEmail);
        userRepository.findByEmail(email)
                .filter(user -> user.getStatus() == UserStatus.ACTIVE)
                .filter(user -> !user.isEmailVerified())
                .filter(user -> user.getPasswordHash() != null)
                .ifPresent(user -> otpService.sendOtp(email, OtpPurpose.EMAIL_VERIFICATION));
    }

    public void requestPasswordReset(String rawEmail) {
        String email = normalizeEmail(rawEmail);
        userRepository.findByEmail(email)
                .filter(user -> user.getStatus() == UserStatus.ACTIVE)
                .filter(user -> user.getPasswordHash() != null)
                .ifPresent(user -> otpService.sendOtp(email, OtpPurpose.PASSWORD_RESET));
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void resetPassword(ResetPasswordRequest request) {
        String email = normalizeEmail(request.email());

        User user = userRepository.findByEmail(email)
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .filter(u -> u.getPasswordHash() != null)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Invalid or expired verification code"
                ));

        otpService.verifyOtp(email, OtpPurpose.PASSWORD_RESET, request.code());

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setUpdatedAt(Instant.now());
        userRepository.saveAndFlush(user);
        userSessionService.revokeAllSessions(user.getId());
        cachedUserLookupService.evictUser(email);
    }

    @Transactional
    public void changePassword(String authenticatedEmail, ChangePasswordRequest request) {
        String email = normalizeEmail(authenticatedEmail);
        User user = userRepository.findByEmail(email)
                .filter(u -> u.getStatus() == UserStatus.ACTIVE)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "User account not found"
                ));

        if (user.getPasswordHash() != null) {
            if (request.currentPassword() == null || request.currentPassword().isBlank()
                    || !passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new ResponseStatusException(
                        HttpStatus.UNAUTHORIZED,
                        "Current password is incorrect"
                );
            }
        }

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setUpdatedAt(Instant.now());
        userRepository.saveAndFlush(user);
        userSessionService.revokeAllSessions(user.getId());
        cachedUserLookupService.evictUser(email);
    }

    public AuthResponse login(LoginRequest request, String userAgent, String ipAddress) {
        return loginWithExpectedRole(request, userAgent, ipAddress, null);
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
        String email = normalizeEmail(request.email());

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

        if (expectedRole != null && !user.hasRole(expectedRole)) {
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

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Incorrect password"
            );
        }

        if (!user.isEmailVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Email not verified. Please verify your email address before logging in."
            );
        }

        Role activeRole;
        if (expectedRole != null) {
            activeRole = expectedRole;
        } else if (user.hasRole(Role.USER)) {
            // Promoted USER + MENTOR and USER-only accounts land on learner dashboard on normal login
            activeRole = Role.USER;
        } else {
            activeRole = user.resolvePrimaryRole();
        }
        return createAuthResponse(user, activeRole, userAgent, ipAddress);
    }

    private AuthResponse createAuthResponse(User user, String userAgent, String ipAddress) {
        Role defaultActive = user.hasRole(Role.USER) ? Role.USER : user.resolvePrimaryRole();
        return createAuthResponse(user, defaultActive, userAgent, ipAddress);
    }

    private AuthResponse createAuthResponse(User user, Role activeRole, String userAgent, String ipAddress) {
        UserSessionService.CreatedSession createdSession =
                userSessionService.createSession(user, userAgent, ipAddress);

        String accessToken = jwtService.generateAccessToken(user, createdSession.sessionId());

        return new AuthResponse(
                accessToken,
                createdSession.rawRefreshToken(),
                "Bearer",
                new UserResponse(
                        user.getId(),
                        user.getEmail(),
                        user.getFullName(),
                        user.getUsername(),
                        user.resolvePrimaryRole(),
                        activeRole,
                        user.getEffectiveRoles()
                )
        );
    }

    private RegisterResponse toRegisterResponse(User user, Role responseRole, boolean verificationRequired, String message) {
        return new RegisterResponse(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getUsername(),
                responseRole,
                user.isEmailVerified(),
                verificationRequired,
                message
        );
    }

    private String normalizeEmail(String rawEmail) {
        return rawEmail.trim().toLowerCase(Locale.ROOT);
    }

    private boolean isEmailUniqueViolation(DataIntegrityViolationException ex) {
        Throwable current = ex;
        while (current != null) {
            String message = current.getMessage();
            if (message != null) {
                String lower = message.toLowerCase(Locale.ROOT);
                if (lower.contains("users_email_key")
                        || lower.contains("unique constraint") && lower.contains("email")
                        || lower.contains("duplicate key") && lower.contains("email")) {
                    return true;
                }
                if (lower.contains("unique constraint") && !lower.contains("check constraint")) {
                    return true;
                }
            }
            current = current.getCause();
        }
        return false;
    }
}
