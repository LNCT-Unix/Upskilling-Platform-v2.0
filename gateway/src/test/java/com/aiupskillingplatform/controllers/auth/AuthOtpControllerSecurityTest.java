package com.aiupskillingplatform.controllers.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.RegisterResponse;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.security.JwtAuthenticationFilter;
import com.aiupskillingplatform.security.SecurityConfig;
import com.aiupskillingplatform.services.auth.AuthService;
import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.GitHubOAuth2UserService;
import com.aiupskillingplatform.services.auth.JwtService;
import com.aiupskillingplatform.services.auth.UserSessionService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItems;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = AuthController.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtService.class})
@TestPropertySource(properties = {
        "jwt.secret=58318d0a252b40e367b3dbe80070b8cbcca8c638d188ee45cab3ab1a653483a5",
        "jwt.expiration-ms=900000",
        "jwt.refresh-expiration-ms=2592000000",
        "app.cookie.secure=false",
        "app.rate-limit.enabled=false"
})
class AuthOtpControllerSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private UserRepository userRepository;

    @MockitoBean
    private UserSessionService userSessionService;

    @MockitoBean
    private CachedUserLookupService cachedUserLookupService;

    @MockitoBean
    private GitHubOAuth2UserService gitHubOAuth2UserService;

    @MockitoBean
    private GitHubOAuth2SuccessHandler gitHubOAuth2SuccessHandler;

    @MockitoBean
    private CacheManager cacheManager;

    @Test
    void register_returns201WithVerificationRequiredAndNoAuthCookies() throws Exception {
        UUID userId = UUID.randomUUID();
        when(authService.register(any())).thenReturn(new RegisterResponse(
                userId, "student@example.com", "Student One", null, Role.USER, false, true, "Check email"
        ));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com","password":"Password123!","fullName":"Student One"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(cookie().doesNotExist("access_token"))
                .andExpect(cookie().doesNotExist("refresh_token"))
                .andExpect(jsonPath("$.emailVerified").value(false))
                .andExpect(jsonPath("$.verificationRequired").value(true))
                .andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    void verifyEmail_setsHttpOnlyCookiesAndReturnsUserResponse() throws Exception {
        UUID userId = UUID.randomUUID();
        UserResponse userResponse = new UserResponse(userId, "student@example.com", "Student One", null, Role.USER);
        when(authService.verifyEmail(any(), any(), any()))
                .thenReturn(new AuthResponse("access-jwt", "sid.refresh", "Bearer", userResponse));
        when(userSessionService.getRefreshExpirationSeconds()).thenReturn(2592000L);

        mockMvc.perform(post("/api/auth/verify-email")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com","code":"123456"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().stringValues("Set-Cookie", hasItems(
                        containsString("access_token=access-jwt"),
                        containsString("refresh_token=sid.refresh")
                )))
                .andExpect(jsonPath("$.email").value("student@example.com"))
                .andExpect(jsonPath("$.role").value("USER"));
    }

    @Test
    void resendVerificationAndForgotPassword_return200WithoutCookies() throws Exception {
        mockMvc.perform(post("/api/auth/resend-verification")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com"}
                                """))
                .andExpect(status().isOk())
                .andExpect(cookie().doesNotExist("access_token"))
                .andExpect(cookie().doesNotExist("refresh_token"));

        mockMvc.perform(post("/api/auth/password/forgot")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com"}
                                """))
                .andExpect(status().isOk())
                .andExpect(cookie().doesNotExist("access_token"))
                .andExpect(cookie().doesNotExist("refresh_token"));

        verify(authService).resendVerificationOtp("student@example.com");
        verify(authService).requestPasswordReset("student@example.com");
    }

    @Test
    void resetPassword_clearsCookiesAndEnforcesCsrfWhenCookiesPresent() throws Exception {
        // Request with auth cookie but without CSRF token -> 403 Forbidden
        mockMvc.perform(post("/api/auth/password/reset")
                        .cookie(new Cookie("access_token", "some-token"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com","code":"123456","newPassword":"NewPassword123!"}
                                """))
                .andExpect(status().isForbidden());

        // Cookie-less request -> permitted, clears cookies on success
        mockMvc.perform(post("/api/auth/password/reset")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"student@example.com","code":"123456","newPassword":"NewPassword123!"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().stringValues("Set-Cookie", hasItems(
                        containsString("access_token=;"),
                        containsString("refresh_token=;")
                )));

        verify(authService).resetPassword(any());
    }

    @Test
    void mentorRegister_whenExistingUserAddsMentorRole_returns201WithoutVerificationRequired() throws Exception {
        UUID userId = UUID.randomUUID();
        when(authService.registerMentor(any())).thenReturn(new RegisterResponse(
                userId,
                "existing@example.com",
                "Existing User",
                null,
                Role.MENTOR,
                true,
                false,
                "Mentor role added to your existing account. You can now log in as a mentor."
        ));

        mockMvc.perform(post("/api/auth/mentor/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"existing@example.com","password":"Password123!","fullName":"Existing User"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("MENTOR"))
                .andExpect(jsonPath("$.emailVerified").value(true))
                .andExpect(jsonPath("$.verificationRequired").value(false));
    }

    @Test
    void changePassword_requiresAuthentication() throws Exception {
        mockMvc.perform(post("/api/auth/password/change")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword":"OldPassword123!","newPassword":"NewPassword123!"}
                                """))
                .andExpect(status().isUnauthorized());
    }
}
