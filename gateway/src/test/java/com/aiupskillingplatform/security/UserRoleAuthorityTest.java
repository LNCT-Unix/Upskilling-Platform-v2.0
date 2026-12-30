package com.aiupskillingplatform.security;

import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.services.auth.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.cache.Cache;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class UserRoleAuthorityTest {

    private static final String TEST_JWT_SECRET = "58318d0a252b40e367b3dbe80070b8cbcca8c638d188ee45cab3ab1a653483a5";

    @Test
    void userRoles_isAuthoritativeForAllRoleCombinationsAndDeterministicPrimaryRole() {
        User userOnly = userWithRoles("u@example.com", Role.USER, Set.of(Role.USER));
        assertEquals(Set.of(Role.USER), userOnly.getEffectiveRoles());
        assertEquals(Role.USER, userOnly.resolvePrimaryRole());
        assertTrue(userOnly.hasRole(Role.USER));
        assertFalse(userOnly.hasRole(Role.MENTOR));

        User mentorOnly = userWithRoles("m@example.com", Role.MENTOR, Set.of(Role.MENTOR));
        assertEquals(Set.of(Role.MENTOR), mentorOnly.getEffectiveRoles());
        assertEquals(Role.MENTOR, mentorOnly.resolvePrimaryRole());
        assertTrue(mentorOnly.hasRole(Role.MENTOR));
        assertFalse(mentorOnly.hasRole(Role.USER));

        User dualRole = userWithRoles("dual@example.com", Role.USER, Set.of(Role.USER, Role.MENTOR));
        assertEquals(Set.of(Role.USER, Role.MENTOR), dualRole.getEffectiveRoles());
        assertEquals(Role.MENTOR, dualRole.resolvePrimaryRole());
        assertTrue(dualRole.hasRole(Role.USER));
        assertTrue(dualRole.hasRole(Role.MENTOR));

        User admin = userWithRoles("admin@example.com", Role.USER, Set.of(Role.ADMIN, Role.USER));
        assertEquals(Set.of(Role.ADMIN, Role.USER), admin.getEffectiveRoles());
        assertEquals(Role.ADMIN, admin.resolvePrimaryRole());
        assertTrue(admin.hasRole(Role.ADMIN));
        assertFalse(admin.hasRole(Role.MENTOR));

        // When roles collection is populated, stale legacy role does not grant extra authority
        User staleLegacy = userWithRoles("stale@example.com", Role.ADMIN, Set.of(Role.USER));
        assertFalse(staleLegacy.hasRole(Role.ADMIN));
        assertTrue(staleLegacy.hasRole(Role.USER));
        assertEquals(Role.USER, staleLegacy.resolvePrimaryRole());
    }

    @Test
    void jwtService_includesRolesClaimAndDeterministicLegacyRole() {
        JwtService jwtService = new JwtService(TEST_JWT_SECRET, 900_000L);
        UUID sessionId = UUID.randomUUID();

        User dualRole = userWithRoles("dual@example.com", Role.USER, Set.of(Role.USER, Role.MENTOR));
        String dualToken = jwtService.generateAccessToken(dualRole, sessionId);
        List<String> dualRoles = jwtService.extractRoles(dualToken);
        assertEquals(2, dualRoles.size());
        assertTrue(dualRoles.containsAll(List.of("USER", "MENTOR")));

        User admin = userWithRoles("admin@example.com", Role.ADMIN, Set.of(Role.ADMIN));
        String adminToken = jwtService.generateAccessToken(admin, sessionId);
        assertEquals(List.of("ADMIN"), jwtService.extractRoles(adminToken));
    }

    @Test
    void customUserDetailsService_extractsAllAuthoritiesFromEffectiveRoles() {
        UserRepository userRepository = mock(UserRepository.class);
        CustomUserDetailsService uds = new CustomUserDetailsService(userRepository);

        User dualRole = userWithRoles("dual@example.com", Role.USER, Set.of(Role.USER, Role.MENTOR));
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(dualRole));

        UserDetails details = uds.loadUserByUsername("dual@example.com");
        Set<String> authorities = details.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .collect(java.util.stream.Collectors.toSet());

        assertEquals(Set.of("ROLE_USER", "ROLE_MENTOR"), authorities);
    }

    @Test
    void cachedUserLookupService_returnsEffectiveRolesAndEvictsStaleCache() {
        UserRepository userRepository = mock(UserRepository.class);
        ConcurrentMapCacheManager cacheManager = new ConcurrentMapCacheManager(CachedUserLookupService.USER_AUTH_CACHE);
        CachedUserLookupService service = new CachedUserLookupService(userRepository, cacheManager);

        User dualRole = userWithRoles("dual@example.com", Role.USER, Set.of(Role.USER, Role.MENTOR));
        when(userRepository.findByEmail("dual@example.com")).thenReturn(Optional.of(dualRole));

        CachedAuthUser cached = service.findByEmail("  Dual@Example.COM ");
        assertNotNull(cached);
        assertEquals(Role.MENTOR, cached.role());
        assertEquals(Set.of(Role.USER, Role.MENTOR), cached.effectiveRoles());

        Cache cache = cacheManager.getCache(CachedUserLookupService.USER_AUTH_CACHE);
        assertNotNull(cache);
        cache.put("dual@example.com", cached);
        assertNotNull(cache.get("dual@example.com"));

        service.evictUser("dual@example.com");
        assertNull(cache.get("dual@example.com"));
    }

    private User userWithRoles(String email, Role legacyRole, Set<Role> roles) {
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail(email);
        user.setFullName("Test User");
        user.setStatus(UserStatus.ACTIVE);
        user.setEmailVerified(true);
        user.setPasswordHash("hashed");
        user.setRole(legacyRole);
        user.setRoles(new java.util.LinkedHashSet<>(roles));
        return user;
    }
}
