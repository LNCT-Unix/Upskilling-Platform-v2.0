package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.LoginRequest;
import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.RegisterResponse;
import com.aiupskillingplatform.dto.auth.ResetPasswordRequest;
import com.aiupskillingplatform.dto.auth.VerifyEmailRequest;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.OtpPurpose;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedUserLookupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceOtpIntegrationTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private JwtService jwtService;

    @Mock
    private CachedUserLookupService cachedUserLookupService;

    @Mock
    private UserSessionService userSessionService;

    @Mock
    private OtpService otpService;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(
                userRepository,
                passwordEncoder,
                jwtService,
                cachedUserLookupService,
                userSessionService,
                otpService
        );
    }

    @Test
    void registerStudent_createsUnverifiedUserAndSendsOtpWithoutSession() {
        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.empty());
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(UUID.randomUUID());
            return u;
        });

        RegisterResponse response = authService.register(
                new RegisterRequest("Student@Example.com", "Password123!", "Student One")
        );

        assertFalse(response.emailVerified());
        assertTrue(response.verificationRequired());
        assertEquals(Role.USER, response.role());
        verify(otpService).sendOtp("student@example.com", OtpPurpose.EMAIL_VERIFICATION);
        verifyNoInteractions(userSessionService);
    }

    @Test
    void registerMentor_createsUnverifiedMentorAndSendsOtpWithoutSession() {
        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.empty());
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(UUID.randomUUID());
            return u;
        });

        RegisterResponse response = authService.registerMentor(
                new RegisterRequest("mentor@example.com", "Password123!", "Mentor One")
        );

        assertFalse(response.emailVerified());
        assertTrue(response.verificationRequired());
        assertEquals(Role.MENTOR, response.role());
        verify(otpService).sendOtp("mentor@example.com", OtpPurpose.EMAIL_VERIFICATION);
        verifyNoInteractions(userSessionService);
    }

    @Test
    void duplicateRegistration_verifiedRejected_unverifiedSameRoleResends_roleSwitchRejected() {
        User verified = userWith("verified@example.com", Role.USER, true, "Password123!");
        when(userRepository.findByEmail("verified@example.com")).thenReturn(Optional.of(verified));

        ResponseStatusException verifiedEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.register(new RegisterRequest("verified@example.com", "Password123!", "Dup"))
        );
        assertEquals(HttpStatus.CONFLICT, verifiedEx.getStatusCode());

        User unverifiedStudent = userWith("pending@example.com", Role.USER, false, "OldPass123!");
        String originalHash = unverifiedStudent.getPasswordHash();
        String originalName = unverifiedStudent.getFullName();
        when(userRepository.findByEmail("pending@example.com")).thenReturn(Optional.of(unverifiedStudent));

        // Role switch from USER -> MENTOR must be rejected
        ResponseStatusException roleSwitchEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.registerMentor(new RegisterRequest("pending@example.com", "Password123!", "Switch"))
        );
        assertEquals(HttpStatus.CONFLICT, roleSwitchEx.getStatusCode());

        // Same role re-registration preserves existing credentials/data and only resends OTP
        RegisterResponse resendResp = authService.register(
                new RegisterRequest("pending@example.com", "NewPass123!", "Attacker Name")
        );
        assertTrue(resendResp.verificationRequired());
        assertEquals(Role.USER, resendResp.role());
        assertEquals(originalHash, unverifiedStudent.getPasswordHash());
        assertEquals(originalName, unverifiedStudent.getFullName());
        assertTrue(passwordEncoder.matches("OldPass123!", unverifiedStudent.getPasswordHash()));
        assertFalse(passwordEncoder.matches("NewPass123!", unverifiedStudent.getPasswordHash()));
        verify(userRepository, never()).saveAndFlush(unverifiedStudent);
        verify(otpService).sendOtp("pending@example.com", OtpPurpose.EMAIL_VERIFICATION);
    }

    @Test
    void verifyEmail_marksUserVerifiedAndCreatesSession() {
        User pending = userWith("verify@example.com", Role.MENTOR, false, "Password123!");
        when(userRepository.findByEmail("verify@example.com")).thenReturn(Optional.of(pending));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        UUID sessionId = UUID.randomUUID();
        when(userSessionService.createSession(eq(pending), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionId, sessionId + ".secret"));
        when(jwtService.generateAccessToken(pending, sessionId)).thenReturn("jwt-token");

        AuthResponse response = authService.verifyEmail(
                new VerifyEmailRequest("verify@example.com", "123456"),
                "JUnit",
                "127.0.0.1"
        );

        assertTrue(pending.isEmailVerified());
        assertEquals("jwt-token", response.accessToken());
        assertEquals(Role.MENTOR, response.user().role());
        verify(otpService).verifyOtp("verify@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456");
        verify(cachedUserLookupService).evictUser("verify@example.com");
    }

    @Test
    void login_unverifiedStudentAndMentor_checksPasswordFirstThenRejectsWith403() {
        User unverifiedStudent = userWith("s@example.com", Role.USER, false, "Correct123!");
        when(userRepository.findByEmail("s@example.com")).thenReturn(Optional.of(unverifiedStudent));

        ResponseStatusException wrongPw = assertThrows(
                ResponseStatusException.class,
                () -> authService.login(new LoginRequest("s@example.com", "Wrong123!"), "ua", "127.0.0.1")
        );
        assertEquals(HttpStatus.UNAUTHORIZED, wrongPw.getStatusCode());

        ResponseStatusException unverifiedEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.login(new LoginRequest("s@example.com", "Correct123!"), "ua", "127.0.0.1")
        );
        assertEquals(HttpStatus.FORBIDDEN, unverifiedEx.getStatusCode());

        User unverifiedMentor = userWith("m@example.com", Role.MENTOR, false, "Correct123!");
        when(userRepository.findByEmail("m@example.com")).thenReturn(Optional.of(unverifiedMentor));

        ResponseStatusException unverifiedMentorEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.loginMentor(new LoginRequest("m@example.com", "Correct123!"), "ua", "127.0.0.1")
        );
        assertEquals(HttpStatus.FORBIDDEN, unverifiedMentorEx.getStatusCode());
        verifyNoInteractions(userSessionService);
    }

    @Test
    void login_afterVerification_succeeds() {
        User verified = userWith("ok@example.com", Role.USER, true, "Correct123!");
        when(userRepository.findByEmail("ok@example.com")).thenReturn(Optional.of(verified));
        UUID sessionId = UUID.randomUUID();
        when(userSessionService.createSession(eq(verified), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionId, sessionId + ".sec"));
        when(jwtService.generateAccessToken(verified, sessionId)).thenReturn("access-ok");

        AuthResponse resp = authService.login(new LoginRequest("ok@example.com", "Correct123!"), "ua", "127.0.0.1");
        assertEquals("access-ok", resp.accessToken());
    }

    @Test
    void resendVerification_onlySendsToEligibleUnverifiedAccounts() {
        User verified = userWith("v@example.com", Role.USER, true, "Pass123!");
        User unverified = userWith("u@example.com", Role.USER, false, "Pass123!");
        when(userRepository.findByEmail("v@example.com")).thenReturn(Optional.of(verified));
        when(userRepository.findByEmail("u@example.com")).thenReturn(Optional.of(unverified));
        when(userRepository.findByEmail("missing@example.com")).thenReturn(Optional.empty());

        authService.resendVerificationOtp("v@example.com");
        authService.resendVerificationOtp("missing@example.com");
        verifyNoInteractions(otpService);

        authService.resendVerificationOtp("u@example.com");
        verify(otpService).sendOtp("u@example.com", OtpPurpose.EMAIL_VERIFICATION);
    }

    @Test
    void requestPasswordReset_skipsGithubOnlyAccountsAndSendsForPasswordAccounts() {
        User githubOnly = new User();
        githubOnly.setId(UUID.randomUUID());
        githubOnly.setEmail("gh@example.com");
        githubOnly.setStatus(UserStatus.ACTIVE);
        githubOnly.setPasswordHash(null);

        User passwordUser = userWith("pw@example.com", Role.USER, true, "Pass123!");
        when(userRepository.findByEmail("gh@example.com")).thenReturn(Optional.of(githubOnly));
        when(userRepository.findByEmail("pw@example.com")).thenReturn(Optional.of(passwordUser));

        authService.requestPasswordReset("gh@example.com");
        verifyNoInteractions(otpService);

        authService.requestPasswordReset("pw@example.com");
        verify(otpService).sendOtp("pw@example.com", OtpPurpose.PASSWORD_RESET);
    }

    @Test
    void resetPassword_updatesPasswordRevokesSessionsAndDoesNotAutoVerifyEmail() {
        User unverifiedUser = userWith("reset@example.com", Role.USER, false, "OldPass123!");
        when(userRepository.findByEmail("reset@example.com")).thenReturn(Optional.of(unverifiedUser));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        authService.resetPassword(new ResetPasswordRequest("reset@example.com", "123456", "NewStrongPass123!"));

        verify(otpService).verifyOtp("reset@example.com", OtpPurpose.PASSWORD_RESET, "123456");
        verify(userSessionService).revokeAllSessions(unverifiedUser.getId());
        verify(cachedUserLookupService).evictUser("reset@example.com");

        ArgumentCaptor<User> savedCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).saveAndFlush(savedCaptor.capture());
        assertFalse(savedCaptor.getValue().isEmailVerified());
        assertTrue(passwordEncoder.matches("NewStrongPass123!", savedCaptor.getValue().getPasswordHash()));
    }

    @Test
    void existingVerifiedUser_canBecomeMentorWithSameEmailAndLogInAsBothRoles() {
        User existingUser = userWith("dual@example.com", Role.USER, true, "Correct123!");
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(existingUser));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        RegisterResponse response = authService.registerMentor(
                new RegisterRequest("Dual@Example.com", "Correct123!", "Dual Role User")
        );

        assertEquals(existingUser.getId(), response.id());
        assertEquals(Role.MENTOR, response.role());
        assertTrue(response.emailVerified());
        assertFalse(response.verificationRequired());
        assertTrue(existingUser.hasRole(Role.USER));
        assertTrue(existingUser.hasRole(Role.MENTOR));
        verify(userRepository).saveAndFlush(existingUser);
        verify(cachedUserLookupService).evictUser("dual@example.com");
        verifyNoInteractions(otpService);

        UUID sessionA = UUID.randomUUID();
        UUID sessionB = UUID.randomUUID();
        when(userSessionService.createSession(eq(existingUser), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionA, sessionA + ".secA"))
                .thenReturn(new UserSessionService.CreatedSession(sessionB, sessionB + ".secB"));
        when(jwtService.generateAccessToken(existingUser, sessionA)).thenReturn("student-jwt");
        when(jwtService.generateAccessToken(existingUser, sessionB)).thenReturn("mentor-jwt");

        AuthResponse studentLogin = authService.login(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals("student-jwt", studentLogin.accessToken());
        assertEquals(Role.USER, studentLogin.user().role());
        assertTrue(studentLogin.user().roles().contains(Role.USER));
        assertTrue(studentLogin.user().roles().contains(Role.MENTOR));

        AuthResponse mentorLogin = authService.loginMentor(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals("mentor-jwt", mentorLogin.accessToken());
        assertEquals(Role.MENTOR, mentorLogin.user().role());
        assertTrue(mentorLogin.user().roles().contains(Role.USER));
        assertTrue(mentorLogin.user().roles().contains(Role.MENTOR));
    }

    @Test
    void existingVerifiedUser_wrongPasswordRejectedWhenAddingMentorRole() {
        User existingUser = userWith("dual@example.com", Role.USER, true, "Correct123!");
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(existingUser));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> authService.registerMentor(new RegisterRequest("dual@example.com", "WrongPass123!", "Dual"))
        );

        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatusCode());
        assertFalse(existingUser.hasRole(Role.MENTOR));
        verify(userRepository, never()).saveAndFlush(any());
        verifyNoInteractions(otpService);
    }

    @Test
    void newMentorRegistration_checkConstraintViolationIsNotMaskedAsDuplicateEmail() {
        when(userRepository.findByEmail("brandnew@example.com")).thenReturn(Optional.empty());
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new org.springframework.dao.DataIntegrityViolationException(
                        "ERROR: new row for relation \"users\" violates check constraint \"users_role_check\""
                ));

        assertThrows(
                org.springframework.dao.DataIntegrityViolationException.class,
                () -> authService.registerMentor(new RegisterRequest("brandnew@example.com", "Password123!", "New Mentor"))
        );
        verifyNoInteractions(otpService);
    }

    @Test
    void duplicateVerifiedMentorRegistration_isRejected_andUserOnlyCannotLoginAsMentor() {
        User verifiedMentor = userWith("mentor@example.com", Role.MENTOR, true, "Correct123!");
        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(verifiedMentor));

        ResponseStatusException dupEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.registerMentor(new RegisterRequest("mentor@example.com", "Correct123!", "Mentor"))
        );
        assertEquals(HttpStatus.CONFLICT, dupEx.getStatusCode());

        User studentOnly = userWith("studentonly@example.com", Role.USER, true, "Correct123!");
        when(userRepository.findByEmail("studentonly@example.com")).thenReturn(Optional.of(studentOnly));

        ResponseStatusException forbiddenEx = assertThrows(
                ResponseStatusException.class,
                () -> authService.loginMentor(new LoginRequest("studentonly@example.com", "Correct123!"), "ua", "127.0.0.1")
        );
        assertEquals(HttpStatus.FORBIDDEN, forbiddenEx.getStatusCode());
    }

    private User userWith(String email, Role role, boolean verified, String rawPassword) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(email);
        u.setFullName("Test User");
        u.setRole(role);
        u.setStatus(UserStatus.ACTIVE);
        u.setEmailVerified(verified);
        u.setPasswordHash(passwordEncoder.encode(rawPassword));
        return u;
    }
}
