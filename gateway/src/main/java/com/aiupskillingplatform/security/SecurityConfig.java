
package com.aiupskillingplatform.security;

import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.GitHubOAuth2UserService;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

@Configuration
public class SecurityConfig {

        private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

        private final JwtAuthenticationFilter jwtAuthenticationFilter;
        private final GitHubOAuth2UserService githubOAuth2UserService;
        private final GitHubOAuth2SuccessHandler githubOAuth2SuccessHandler;
        private final boolean cookieSecure;
        private final String[] allowedOriginPatterns;

        public SecurityConfig(
                        JwtAuthenticationFilter jwtAuthenticationFilter,
                        GitHubOAuth2UserService githubOAuth2UserService,
                        GitHubOAuth2SuccessHandler githubOAuth2SuccessHandler,
                        @Value("${app.cookie.secure:false}") boolean cookieSecure,
                        @Value("${cors.allowed-origin-patterns:http://localhost:*,http://127.0.0.1:*,https://localhost:*,https://127.0.0.1:*,https://*.trycloudflare.com,https://*.ngrok-free.app,https://*.ngrok.app,https://*.ngrok.io,https://*.loca.lt}") String[] allowedOriginPatterns) {
                this.jwtAuthenticationFilter = jwtAuthenticationFilter;
                this.githubOAuth2UserService = githubOAuth2UserService;
                this.githubOAuth2SuccessHandler = githubOAuth2SuccessHandler;
                this.cookieSecure = cookieSecure;
                this.allowedOriginPatterns = allowedOriginPatterns;
        }

        // Password Encoding
        @Bean
        public PasswordEncoder passwordEncoder() {
                return new BCryptPasswordEncoder(12);
        }

        // CORS Configuration
        @Bean
        public CorsConfigurationSource corsConfigurationSource() {

                CorsConfiguration configuration = new CorsConfiguration();

                // Allowed frontend origins
                configuration.setAllowedOriginPatterns(
                                Arrays.asList(allowedOriginPatterns));

                // Allowed HTTP methods
                configuration.setAllowedMethods(List.of(
                                "GET",
                                "POST",
                                "PUT",
                                "PATCH",
                                "DELETE",
                                "OPTIONS"));

                // Allowed request headers
                configuration.setAllowedHeaders(List.of("*"));

                // Headers accessible to frontend
                configuration.setExposedHeaders(List.of(
                                "Authorization"));

                // Support cookies and credentials
                configuration.setAllowCredentials(true);

                // Cache preflight response for 1 hour
                configuration.setMaxAge(3600L);

                UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();

                source.registerCorsConfiguration("/**", configuration);

                return source;
        }

        // Spring Security Filter Chain
        @Bean
        public SecurityFilterChain securityFilterChain(
                        HttpSecurity http,
                        CorsConfigurationSource corsConfigurationSource) throws Exception {

                CookieCsrfTokenRepository csrfTokenRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
                csrfTokenRepository.setCookiePath("/");
                csrfTokenRepository.setCookieCustomizer(cookie -> cookie
                                .sameSite("Lax")
                                .secure(cookieSecure));

                CsrfTokenRequestAttributeHandler csrfRequestHandler = new CsrfTokenRequestAttributeHandler();
                // Eagerly resolve CsrfToken so XSRF-TOKEN cookie is written on responses
                csrfRequestHandler.setCsrfRequestAttributeName(null);

                http

                                .csrf(csrf -> csrf
                                                .csrfTokenRepository(csrfTokenRepository)
                                                .csrfTokenRequestHandler(csrfRequestHandler)
                                                .ignoringRequestMatchers(
                                                                "/api/auth/login",
                                                                "/api/auth/register",
                                                                "/api/auth/mentor/login",
                                                                "/api/auth/mentor/register")
                                                .ignoringRequestMatchers(this::isCookieLessRequest))

                                .cors(cors -> cors.configurationSource(corsConfigurationSource))

                                .sessionManagement(session -> session.sessionCreationPolicy(
                                                SessionCreationPolicy.IF_REQUIRED))

                                .securityContext(context -> context.securityContextRepository(
                                                new NullSecurityContextRepository()))

                                .exceptionHandling(exception -> exception

                                                .authenticationEntryPoint(
                                                                new HttpStatusEntryPoint(
                                                                                HttpStatus.UNAUTHORIZED))

                                                .accessDeniedHandler((request, response, ex) -> response.sendError(
                                                                HttpStatus.FORBIDDEN.value())))

                                .authorizeHttpRequests(auth -> auth

                                                .dispatcherTypeMatchers(
                                                                DispatcherType.ERROR)
                                                .permitAll()

                                                .requestMatchers(
                                                                HttpMethod.OPTIONS,
                                                                "/**")
                                                .permitAll()

                                                .requestMatchers(
                                                                "/",
                                                                "/api/auth/register",
                                                                "/api/auth/login",
                                                                "/api/auth/mentor/register",
                                                                "/api/auth/mentor/login",
                                                                "/api/auth/refresh",
                                                                "/api/auth/logout",
                                                                "/api/auth/csrf",
                                                                "/api/auth/verify-email",
                                                                "/api/auth/resend-verification",
                                                                "/api/auth/password/forgot",
                                                                "/api/auth/password/reset",
                                                                "/oauth2/**",
                                                                "/login/oauth2/**",
                                                                "/track/**",
                                                                "/api/tracks/*/graph",
                                                                "/api/roadmaps/**",
                                                                "/api/health",
                                                                "/api/auth/oauth2/exchange",
                                                                "/swagger-ui.html",
                                                                "/swagger-ui/**",
                                                                "/v3/api-docs",
                                                                "/v3/api-docs/**")
                                                .permitAll()

                                                .requestMatchers(
                                                                HttpMethod.POST,
                                                                "/api/mentor/onboard")
                                                .authenticated()

                                                .requestMatchers(
                                                                HttpMethod.POST,
                                                                "/api/mentor/join")
                                                .hasRole("USER")

                                                .requestMatchers(
                                                                "/api/mentor/**")
                                                .hasRole("MENTOR")

                                                .anyRequest().authenticated())

             

                                .oauth2Login(oauth2 -> oauth2

                                                .userInfoEndpoint(userInfo -> userInfo.userService(
                                                                githubOAuth2UserService))

                                                .successHandler(
                                                                githubOAuth2SuccessHandler))

                                .addFilterBefore(
                                                originValidationFilter(corsConfigurationSource),
                                                CsrfFilter.class)

                                .addFilterBefore(
                                                jwtAuthenticationFilter,
                                                UsernamePasswordAuthenticationFilter.class);

                return http.build();
        }

        private boolean isCookieLessRequest(HttpServletRequest request) {
                return !hasAuthCookie(request);
        }

        private boolean hasAuthCookie(HttpServletRequest request) {
                Cookie[] cookies = request.getCookies();
                if (cookies == null) {
                        return false;
                }
                for (Cookie cookie : cookies) {
                        String name = cookie.getName();
                        if ("access_token".equals(name) || "refresh_token".equals(name)) {
                                if (cookie.getValue() != null && !cookie.getValue().isBlank()) {
                                        return true;
                                }
                        }
                }
                return false;
        }

        private OncePerRequestFilter originValidationFilter(CorsConfigurationSource corsConfigurationSource) {
                return new OncePerRequestFilter() {
                        @Override
                        protected void doFilterInternal(
                                        HttpServletRequest request,
                                        HttpServletResponse response,
                                        FilterChain filterChain) throws ServletException, IOException {
                                if (!SAFE_METHODS.contains(request.getMethod()) && hasAuthCookie(request)) {
                                        String sourceOrigin = extractSourceOrigin(request);
                                        if (sourceOrigin != null) {
                                                CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(request);
                                                if (config == null || config.checkOrigin(sourceOrigin) == null) {
                                                        response.sendError(HttpStatus.FORBIDDEN.value(), "Invalid request origin");
                                                        return;
                                                }
                                        }
                                }
                                filterChain.doFilter(request, response);
                        }
                };
        }

        private String extractSourceOrigin(HttpServletRequest request) {
                String origin = request.getHeader("Origin");
                if (origin != null && !origin.isBlank()) {
                        return origin;
                }
                String referer = request.getHeader("Referer");
                if (referer != null && !referer.isBlank()) {
                        try {
                                URI uri = URI.create(referer);
                                if (uri.getScheme() != null && uri.getHost() != null) {
                                        return uri.getPort() > 0
                                                        ? uri.getScheme() + "://" + uri.getHost() + ":" + uri.getPort()
                                                        : uri.getScheme() + "://" + uri.getHost();
                                }
                        } catch (IllegalArgumentException ignored) {
                                return referer;
                        }
                }
                return null;
        }

        @Bean
        public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterRegistration() {

                FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(
                                jwtAuthenticationFilter);

                registration.setEnabled(false);

                return registration;
        }
}
