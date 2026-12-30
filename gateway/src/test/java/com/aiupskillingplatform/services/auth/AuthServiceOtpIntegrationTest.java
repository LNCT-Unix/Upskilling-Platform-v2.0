package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.ChangePasswordRequest;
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
import com.aiupskillingplatform.services.mentor.MentorService;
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

    @Mock
    private MentorService mentorService;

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
                otpService,
                mentorService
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
        verifyNoInteractions(mentorService);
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
        verify(mentorService).ensureProfileExists(pending);
    }

    @Test
    void verifyEmail_invalidOtpDoesNotCreateMentorProfile_andUserVerificationDoesNotCreateMentorProfile() {
        User pendingMentor = userWith("badotp@example.com", Role.MENTOR, false, "Password123!");
        when(userRepository.findByEmail("badotp@example.com")).thenReturn(Optional.of(pendingMentor));
        doThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired verification code"))
                .when(otpService).verifyOtp("badotp@example.com", OtpPurpose.EMAIL_VERIFICATION, "000000");

        assertThrows(
                ResponseStatusException.class,
                () -> authService.verifyEmail(new VerifyEmailRequest("badotp@example.com", "000000"), "JUnit", "127.0.0.1")
        );
        verifyNoInteractions(mentorService);

        User pendingStudent = userWith("studentverify@example.com", Role.USER, false, "Password123!");
        when(userRepository.findByEmail("studentverify@example.com")).thenReturn(Optional.of(pendingStudent));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        UUID sessionId = UUID.randomUUID();
        when(userSessionService.createSession(eq(pendingStudent), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionId, sessionId + ".sec"));
        when(jwtService.generateAccessToken(pendingStudent, sessionId)).thenReturn("student-jwt");

        authService.verifyEmail(new VerifyEmailRequest("studentverify@example.com", "123456"), "JUnit", "127.0.0.1");
        verifyNoInteractions(mentorService);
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
    void unauthenticatedRegistration_cannotClaimOrModifyExistingVerifiedUserOrMentorAccount() {
        User verifiedMentor = userWith("mentor@example.com", Role.MENTOR, true, "Correct123!");
        when(userRepository.findByEmail("mentor@example.com")).thenReturn(Optional.of(verifiedMentor));

        ResponseStatusException claimByUserSignup = assertThrows(
                ResponseStatusException.class,
                () -> authService.register(new RegisterRequest("mentor@example.com", "Correct123!", "Attacker"))
        );
        assertEquals(HttpStatus.CONFLICT, claimByUserSignup.getStatusCode());
        assertEquals("An account with this email already exists. Please log in instead.", claimByUserSignup.getReason());
        assertFalse(verifiedMentor.hasRole(Role.USER));
        assertTrue(verifiedMentor.hasRole(Role.MENTOR));
        verify(userRepository, never()).saveAndFlush(any());
        verifyNoInteractions(otpService, cachedUserLookupService);

        User verifiedUser = userWith("student@example.com", Role.USER, true, "Correct123!");
        when(userRepository.findByEmail("student@example.com")).thenReturn(Optional.of(verifiedUser));

        ResponseStatusException claimByMentorSignup = assertThrows(
                ResponseStatusException.class,
                () -> authService.registerMentor(new RegisterRequest("student@example.com", "Correct123!", "Attacker"))
        );
        assertEquals(HttpStatus.CONFLICT, claimByMentorSignup.getStatusCode());
        assertEquals("An account with this email already exists. Please log in instead.", claimByMentorSignup.getReason());
        assertFalse(verifiedUser.hasRole(Role.MENTOR));
        verify(userRepository, never()).saveAndFlush(any());
        verifyNoInteractions(otpService, cachedUserLookupService);
    }

    @Test
    void dualRoleAccount_canLogInAsBothUserAndMentor() {
        User dualRole = userWith("dual@example.com", Role.USER, true, "Correct123!");
        dualRole.addRole(Role.MENTOR);
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(dualRole));

        UUID sessionA = UUID.randomUUID();
        UUID sessionB = UUID.randomUUID();
        when(userSessionService.createSession(eq(dualRole), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionA, sessionA + ".secA"))
                .thenReturn(new UserSessionService.CreatedSession(sessionB, sessionB + ".secB"));
        when(jwtService.generateAccessToken(dualRole, sessionA)).thenReturn("student-jwt");
        when(jwtService.generateAccessToken(dualRole, sessionB)).thenReturn("mentor-jwt");

        AuthResponse studentLogin = authService.login(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals("student-jwt", studentLogin.accessToken());
        assertTrue(studentLogin.user().roles().contains(Role.USER));
        assertTrue(studentLogin.user().roles().contains(Role.MENTOR));

        AuthResponse mentorLogin = authService.loginMentor(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals("mentor-jwt", mentorLogin.accessToken());
        assertTrue(mentorLogin.user().roles().contains(Role.USER));
        assertTrue(mentorLogin.user().roles().contains(Role.MENTOR));
    }

    @Test
    void changePassword_requiresCurrentPasswordForPasswordAccountsAndSupportsGithubOAuth() {
        User passwordUser = userWith("pwuser@example.com", Role.USER, true, "OldPass123!");
        when(userRepository.findByEmail("pwuser@example.com")).thenReturn(Optional.of(passwordUser));
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        ResponseStatusException wrongCurrent = assertThrows(
                ResponseStatusException.class,
                () -> authService.changePassword("pwuser@example.com", new ChangePasswordRequest("WrongPass!", "NewPass123!"))
        );
        assertEquals(HttpStatus.UNAUTHORIZED, wrongCurrent.getStatusCode());
        verify(userSessionService, never()).revokeAllSessions(any());

        authService.changePassword("pwuser@example.com", new ChangePasswordRequest("OldPass123!", "NewPass123!"));
        assertTrue(passwordEncoder.matches("NewPass123!", passwordUser.getPasswordHash()));
        verify(userSessionService).revokeAllSessions(passwordUser.getId());
        verify(cachedUserLookupService).evictUser("pwuser@example.com");

        // GitHub OAuth account with no initial password can set one while authenticated
        User githubUser = new User();
        githubUser.setId(UUID.randomUUID());
        githubUser.setEmail("ghuser@example.com");
        githubUser.setFullName("GH User");
        githubUser.setRole(Role.USER);
        githubUser.setStatus(UserStatus.ACTIVE);
        githubUser.setEmailVerified(true);
        githubUser.setPasswordHash(null);
        when(userRepository.findByEmail("ghuser@example.com")).thenReturn(Optional.of(githubUser));

        authService.changePassword("ghuser@example.com", new ChangePasswordRequest(null, "InitialPass123!"));
        assertTrue(passwordEncoder.matches("InitialPass123!", githubUser.getPasswordHash()));
        verify(userSessionService).revokeAllSessions(githubUser.getId());
        verify(cachedUserLookupService).evictUser("ghuser@example.com");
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

        // Unified /api/auth/login also authenticates MENTOR-only accounts
        UUID mentorSession = UUID.randomUUID();
        when(userSessionService.createSession(eq(verifiedMentor), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(mentorSession, mentorSession + ".secM"));
        when(jwtService.generateAccessToken(verifiedMentor, mentorSession)).thenReturn("unified-mentor-jwt");

        AuthResponse unifiedMentorLogin = authService.login(
                new LoginRequest("mentor@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals("unified-mentor-jwt", unifiedMentorLogin.accessToken());
        assertEquals(Role.MENTOR, unifiedMentorLogin.user().role());
        assertEquals(Role.MENTOR, unifiedMentorLogin.user().activeRole());
        assertTrue(unifiedMentorLogin.user().roles().contains(Role.MENTOR));
    }

    @Test
    void promotedDualRoleUser_normalLoginSetsUserActiveRole_mentorLoginSetsMentorActiveRole() {
        User dualRole = userWith("dual@example.com", Role.USER, true, "Correct123!");
        dualRole.addRole(Role.MENTOR);
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(dualRole));

        UUID sid1 = UUID.randomUUID();
        UUID sid2 = UUID.randomUUID();
        when(userSessionService.createSession(eq(dualRole), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sid1, sid1 + ".s1"))
                .thenReturn(new UserSessionService.CreatedSession(sid2, sid2 + ".s2"));
        when(jwtService.generateAccessToken(dualRole, sid1)).thenReturn("jwt-normal");
        when(jwtService.generateAccessToken(dualRole, sid2)).thenReturn("jwt-mentor");

        AuthResponse normalResp = authService.login(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals(Role.USER, normalResp.user().activeRole());
        assertTrue(normalResp.user().roles().containsAll(java.util.Set.of(Role.USER, Role.MENTOR)));

        AuthResponse mentorResp = authService.loginMentor(
                new LoginRequest("dual@example.com", "Correct123!"), "ua", "127.0.0.1"
        );
        assertEquals(Role.MENTOR, mentorResp.user().activeRole());
        assertTrue(mentorResp.user().roles().containsAll(java.util.Set.of(Role.USER, Role.MENTOR)));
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
