package com.aiupskillingplatform.security;

import com.aiupskillingplatform.enums.Role;
import com.aiupskillingplatform.enums.UserStatus;
import com.aiupskillingplatform.services.auth.JwtService;
import com.aiupskillingplatform.services.auth.UserSessionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    public static final String ACCESS_COOKIE = "access_token";
    public static final String CURRENT_SESSION_ID_ATTR = "CURRENT_SESSION_ID";

    private final JwtService jwtService;
    private final CachedUserLookupService cachedUserLookupService;
    private final UserSessionService userSessionService;

    public JwtAuthenticationFilter(
            JwtService jwtService,
            CachedUserLookupService cachedUserLookupService,
            UserSessionService userSessionService
    ) {
        this.jwtService = jwtService;
        this.cachedUserLookupService = cachedUserLookupService;
        this.userSessionService = userSessionService;
    }

    private String extractToken(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (ACCESS_COOKIE.equals(cookie.getName())) {
                    String value = cookie.getValue();
                    if (value != null && !value.isBlank()) {
                        return value;
                    }
                }
            }
        }

        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            return authHeader.substring(7);
        }

        return null;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {

        String token = extractToken(request);

        if (token == null) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            String email = jwtService.extractUsername(token);
            UUID sessionId = jwtService.extractSessionId(token);

            if (email != null &&
                    sessionId != null &&
                    SecurityContextHolder.getContext().getAuthentication() == null) {

                CachedAuthUser authUser = cachedUserLookupService.findByEmail(email);
                if (authUser == null) {
                    throw new UsernameNotFoundException("User not found");
                }
                if (authUser.status() != UserStatus.ACTIVE) {
                    throw new DisabledException("User account is disabled");
                }

                String[] roleNames = authUser.effectiveRoles().stream()
                        .map(Role::name)
                        .toArray(String[]::new);

                UserDetails userDetails = org.springframework.security.core.userdetails.User
                        .withUsername(authUser.email())
                        .password("")
                        .roles(roleNames)
                        .build();

                if (jwtService.isTokenValid(token, userDetails)
                        && userSessionService.isSessionActive(sessionId, authUser.id())) {

                    UsernamePasswordAuthenticationToken authentication =
                            new UsernamePasswordAuthenticationToken(
                                    userDetails,
                                    null,
                                    userDetails.getAuthorities()
                            );

                    authentication.setDetails(
                            new WebAuthenticationDetailsSource()
                                    .buildDetails(request)
                    );

                    request.setAttribute(CURRENT_SESSION_ID_ATTR, sessionId);
                    SecurityContextHolder.getContext()
                            .setAuthentication(authentication);
                }
            }

        } catch (RuntimeException ex) {
            SecurityContextHolder.clearContext();
        }

        filterChain.doFilter(request, response);
    }
}