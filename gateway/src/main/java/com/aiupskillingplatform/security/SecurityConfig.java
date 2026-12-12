
package com.aiupskillingplatform.security;

import com.aiupskillingplatform.services.auth.GitHubOAuth2SuccessHandler;
import com.aiupskillingplatform.services.auth.GitHubOAuth2UserService;

import jakarta.servlet.DispatcherType;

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
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
public class SecurityConfig {

        private final JwtAuthenticationFilter jwtAuthenticationFilter;
        private final GitHubOAuth2UserService githubOAuth2UserService;
        private final GitHubOAuth2SuccessHandler githubOAuth2SuccessHandler;

        public SecurityConfig(
                        JwtAuthenticationFilter jwtAuthenticationFilter,
                        GitHubOAuth2UserService githubOAuth2UserService,
                        GitHubOAuth2SuccessHandler githubOAuth2SuccessHandler) {
                this.jwtAuthenticationFilter = jwtAuthenticationFilter;
                this.githubOAuth2UserService = githubOAuth2UserService;
                this.githubOAuth2SuccessHandler = githubOAuth2SuccessHandler;
        }

        // Password Encoding
        @Bean
        public PasswordEncoder passwordEncoder() {
                return new BCryptPasswordEncoder(12);
        }

        // CORS Configuration
        @Bean
        public CorsConfigurationSource corsConfigurationSource(
                        @Value("${cors.allowed-origin-patterns:http://localhost:*,http://127.0.0.1:*,https://localhost:*,https://127.0.0.1:*,https://*.trycloudflare.com,https://*.ngrok-free.app,https://*.ngrok.app,https://*.ngrok.io,https://*.loca.lt}") String[] allowedOriginPatterns) {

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

                http

                                .csrf(csrf -> csrf.disable())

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
                                                                "/api/auth/logout",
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
                                                                "/api/admin/**")
                                                .hasRole("ADMIN")

                                                .anyRequest().authenticated())

                                .oauth2Login(oauth2 -> oauth2

                                                .userInfoEndpoint(userInfo -> userInfo.userService(
                                                                githubOAuth2UserService))

                                                .successHandler(
                                                                githubOAuth2SuccessHandler))

                                .addFilterBefore(
                                                jwtAuthenticationFilter,
                                                UsernamePasswordAuthenticationFilter.class);

                return http.build();
        }

        @Bean
        public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterRegistration() {

                FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(
                                jwtAuthenticationFilter);

                registration.setEnabled(false);

                return registration;
        }
}
