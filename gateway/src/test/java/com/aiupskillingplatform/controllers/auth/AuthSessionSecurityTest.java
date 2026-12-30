package com.aiupskillingplatform.controllers.auth;

import com.aiupskillingplatform.dto.auth.AuthResponse;
import com.aiupskillingplatform.dto.auth.SessionResponse;
import com.aiupskillingplatform.dto.auth.UserResponse;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedAuthUser;
import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.security.JwtAuthenticationFilter;
import com.aiupskillingplatform.security.SecurityConfig;
import com.aiupskillingplatform.services.auth.AuthService;
import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.GitHubOAuth2UserService;
import com.aiupskillingplatform.services.auth.JwtService;
import com.aiupskillingplatform.services.auth.UserSessionService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.cache.CacheManager;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
class AuthSessionSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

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

    private User user;
    private UUID sessionA;
    private UUID sessionB;
    private String tokenA;
    private String tokenB;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("dev@example.com");
        user.setFullName("Dev User");
        user.setRole(Role.USER);
        user.setStatus(UserStatus.ACTIVE);

        sessionA = UUID.randomUUID();
        sessionB = UUID.randomUUID();
        tokenA = jwtService.generateAccessToken(user, sessionA);
        tokenB = jwtService.generateAccessToken(user, sessionB);

        when(cachedUserLookupService.findByEmail("dev@example.com"))
                .thenReturn(new CachedAuthUser(user.getId(), user.getEmail(), Role.USER, UserStatus.ACTIVE));
        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(userSessionService.getRefreshExpirationSeconds()).thenReturn(2592000L);
    }

    @Test
    void login_setsAccessAndRefreshHttpOnlyCookiesWithoutCsrfRequirement() throws Exception {
        UserResponse userResp = new UserResponse(user.getId(), user.getEmail(), user.getFullName(), null, Role.USER);
        when(authService.login(any(), any(), any()))
                .thenReturn(new AuthResponse(tokenA, sessionA + ".secretA", "Bearer", userResp));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"dev@example.com\",\"password\":\"password123\"}"))
                .andExpect(status().isOk())
                .andExpect(header().stringValues("Set-Cookie",
                        org.hamcrest.Matchers.hasItems(
                                containsString("access_token="),
                                containsString("refresh_token=")
                        )));
    }

    @Test
    void multiDeviceAccess_deviceARevokedDoesNotAffectDeviceB() throws Exception {
        when(userSessionService.isSessionActive(sessionA, user.getId())).thenReturn(false);
        when(userSessionService.isSessionActive(sessionB, user.getId())).thenReturn(true);

        mockMvc.perform(get("/api/auth/me")
                        .cookie(new Cookie("access_token", tokenA)))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/auth/me")
                        .cookie(new Cookie("access_token", tokenB)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("dev@example.com"));
    }

    @Test
    void refresh_requiresCsrfForCookieRequestAndRotatesTokens() throws Exception {
        // Without CSRF token -> 403 Forbidden
        mockMvc.perform(post("/api/auth/refresh")
                        .cookie(new Cookie("refresh_token", sessionA + ".oldSecret")))
                .andExpect(status().isForbidden());

        when(userSessionService.rotateRefreshToken(sessionA + ".oldSecret"))
                .thenReturn(UserSessionService.RefreshResult.success(user, sessionA, sessionA + ".newSecret"));

        mockMvc.perform(post("/api/auth/refresh")
                        .with(csrf())
                        .cookie(new Cookie("refresh_token", sessionA + ".oldSecret")))
                .andExpect(status().isOk())
                .andExpect(header().stringValues("Set-Cookie",
                        org.hamcrest.Matchers.hasItems(
                                containsString("access_token="),
                                containsString("refresh_token=" + sessionA + ".newSecret")
                        )));
    }

    @Test
    void refresh_concurrentConflictReturns409WithoutClearingCookies() throws Exception {
        when(userSessionService.rotateRefreshToken(sessionA + ".racingSecret"))
                .thenReturn(UserSessionService.RefreshResult.concurrentConflict());

        mockMvc.perform(post("/api/auth/refresh")
                        .with(csrf())
                        .cookie(new Cookie("refresh_token", sessionA + ".racingSecret")))
                .andExpect(status().isConflict())
                .andExpect(header().doesNotExist("Set-Cookie"));
    }

    @Test
    void logout_revokesCurrentSessionEvenWithoutValidAccessToken() throws Exception {
        when(userSessionService.extractSessionIdFromRawRefreshToken(sessionA + ".secretA"))
                .thenReturn(sessionA);

        mockMvc.perform(post("/api/auth/logout")
                        .with(csrf())
                        .cookie(new Cookie("refresh_token", sessionA + ".secretA")))
                .andExpect(status().isNoContent())
                .andExpect(header().stringValues("Set-Cookie",
                        org.hamcrest.Matchers.hasItems(
                                containsString("Max-Age=0"),
                                containsString("refresh_token=;")
                        )));

        verify(userSessionService).revokeSession(sessionA);
    }

    @Test
    void logoutAll_revokesAllUserSessions() throws Exception {
        when(userSessionService.isSessionActive(sessionA, user.getId())).thenReturn(true);

        mockMvc.perform(post("/api/auth/logout-all")
                        .with(csrf())
                        .cookie(new Cookie("access_token", tokenA)))
                .andExpect(status().isNoContent());

        verify(userSessionService).revokeAllSessions(user.getId());
    }

    @Test
    void sessionsListAndCrossUserRevoke_behavesSafely() throws Exception {
        when(userSessionService.isSessionActive(sessionA, user.getId())).thenReturn(true);
        when(userSessionService.listActiveSessions(user.getId(), sessionA))
                .thenReturn(List.of(new SessionResponse(
                        sessionA, "Chrome", "127.0.0.1",
                        Instant.now(), Instant.now(), Instant.now().plusSeconds(3600), true
                )));
        UUID otherSession = UUID.randomUUID();
        when(userSessionService.revokeUserSession(otherSession, user.getId())).thenReturn(false);

        mockMvc.perform(get("/api/auth/sessions")
                        .cookie(new Cookie("access_token", tokenA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].current").value(true));

        mockMvc.perform(delete("/api/auth/sessions/{id}", otherSession)
                        .with(csrf())
                        .cookie(new Cookie("access_token", tokenA)))
                .andExpect(status().isNotFound());
    }

    @Test
    void oauth2Exchange_createsSessionAndSetsBothCookies() throws Exception {
        MockHttpSession httpSession = new MockHttpSession();
        httpSession.setAttribute(GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_CODE, "code-123");
        httpSession.setAttribute(GitHubOAuth2SuccessHandler.SESSION_USER_ID, user.getId().toString());
        httpSession.setAttribute(GitHubOAuth2SuccessHandler.SESSION_EXCHANGE_EXPIRY, Instant.now().plusSeconds(60).toEpochMilli());

        when(userSessionService.createSession(eq(user), any(), any()))
                .thenReturn(new UserSessionService.CreatedSession(sessionA, sessionA + ".oauthSecret"));

        mockMvc.perform(post("/api/auth/oauth2/exchange")
                        .with(csrf())
                        .session(httpSession)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"code-123\"}"))
                .andExpect(status().isOk())
                .andExpect(header().stringValues("Set-Cookie",
                        org.hamcrest.Matchers.hasItems(
                                containsString("access_token="),
                                containsString("refresh_token=" + sessionA + ".oauthSecret")
                        )));
    }

    @Test
    void register_duplicateEmailReturns409Conflict() throws Exception {
        when(authService.register(any()))
                .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered"));

        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"dup@example.com\",\"password\":\"Password123!\",\"fullName\":\"Dup User\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.message").value("Email already registered"));
    }

    @Test
    void me_returnsAuthoritativeRolesAndDeterministicLegacyRoleForDualRoleAndAdmin() throws Exception {
        User dualUser = new User();
        dualUser.setId(UUID.randomUUID());
        dualUser.setEmail("dual@example.com");
        dualUser.setFullName("Dual Role");
        dualUser.setStatus(UserStatus.ACTIVE);
        dualUser.setRole(Role.USER);
        dualUser.setRoles(new java.util.LinkedHashSet<>(List.of(Role.USER, Role.MENTOR)));

        UUID dualSession = UUID.randomUUID();
        String dualToken = jwtService.generateAccessToken(dualUser, dualSession);
        when(cachedUserLookupService.findByEmail("dual@example.com"))
                .thenReturn(new CachedAuthUser(dualUser.getId(), "dual@example.com", Role.MENTOR, java.util.Set.of(Role.USER, Role.MENTOR), UserStatus.ACTIVE));
        when(userSessionService.isSessionActive(dualSession, dualUser.getId())).thenReturn(true);
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(dualUser));

        mockMvc.perform(get("/api/auth/me").cookie(new Cookie("access_token", dualToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("MENTOR"))
                .andExpect(jsonPath("$.roles", org.hamcrest.Matchers.containsInAnyOrder("USER", "MENTOR")));

        User adminUser = new User();
        adminUser.setId(UUID.randomUUID());
        adminUser.setEmail("admin@example.com");
        adminUser.setFullName("Admin User");
        adminUser.setStatus(UserStatus.ACTIVE);
        adminUser.setRole(Role.ADMIN);
        adminUser.setRoles(new java.util.LinkedHashSet<>(List.of(Role.ADMIN)));

        UUID adminSession = UUID.randomUUID();
        String adminToken = jwtService.generateAccessToken(adminUser, adminSession);
        when(cachedUserLookupService.findByEmail("admin@example.com"))
                .thenReturn(new CachedAuthUser(adminUser.getId(), "admin@example.com", Role.ADMIN, java.util.Set.of(Role.ADMIN), UserStatus.ACTIVE));
        when(userSessionService.isSessionActive(adminSession, adminUser.getId())).thenReturn(true);
        when(userRepository.findByEmail("admin@example.com")).thenReturn(Optional.of(adminUser));

        mockMvc.perform(get("/api/auth/me").cookie(new Cookie("access_token", adminToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ADMIN"))
                .andExpect(jsonPath("$.roles", org.hamcrest.Matchers.contains("ADMIN")));
    }
}
