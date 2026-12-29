package com.aiupskillingplatform.ratelimit;

import com.aiupskillingplatform.services.auth.UserSessionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

@Slf4j
@Configuration
@EnableConfigurationProperties(RateLimitProperties.class)
@ConditionalOnProperty(name = "app.rate-limit.enabled", havingValue = "true", matchIfMissing = true)
public class RateLimitWebConfig implements WebMvcConfigurer {

    private static final String LOGIN_PATH = "/api/auth/login";
    private static final String MENTOR_LOGIN_PATH = "/api/auth/mentor/login";
    private static final String VERIFY_EMAIL_PATH = "/api/auth/verify-email";
    private static final String RESEND_VERIFICATION_PATH = "/api/auth/resend-verification";
    private static final String FORGOT_PASSWORD_PATH = "/api/auth/password/forgot";
    private static final String RESET_PASSWORD_PATH = "/api/auth/password/reset";
    private static final int MAX_CACHED_LOGIN_BODY_BYTES = 16 * 1024;

    private final RateLimitProperties properties;
    private final ObjectProvider<StringRedisTemplate> redisTemplateProvider;
    private final UserSessionService userSessionService;
    private final ObjectMapper objectMapper;

    public RateLimitWebConfig(
            RateLimitProperties properties,
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            UserSessionService userSessionService,
            ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.redisTemplateProvider = redisTemplateProvider;
        this.userSessionService = userSessionService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        StringRedisTemplate redisTemplate = redisTemplateProvider.getIfAvailable();
        if (redisTemplate == null) {
            if (properties.isFailClosed()) {
                throw new IllegalStateException(
                        "Rate limiting is enabled with failClosed=true, but StringRedisTemplate bean is unavailable."
                );
            }
            log.warn("Rate limiting is running in fail-open mode without StringRedisTemplate; requests will not be rate-limited.");
            return;
        }

        RateLimiterService rateLimiterService = new RateLimiterService(redisTemplate);
        RateLimitInterceptor interceptor = new RateLimitInterceptor(
                properties, rateLimiterService, userSessionService, objectMapper);
        registry.addInterceptor(interceptor)
                .addPathPatterns("/api/**");
    }

    /**
     * Caches the request body exclusively for POST /api/auth/login so RateLimitInterceptor
     * can inspect the normalized email without consuming the stream before @RequestBody binding.
     */
    @Bean
    public FilterRegistrationBean<OncePerRequestFilter> loginBodyCachingFilter() {
        FilterRegistrationBean<OncePerRequestFilter> registration = new FilterRegistrationBean<>();
        registration.setFilter(new OncePerRequestFilter() {
            @Override
            protected void doFilterInternal(
                    HttpServletRequest request,
                    HttpServletResponse response,
                    FilterChain filterChain
            ) throws ServletException, IOException {
                String uri = request.getRequestURI();
                if (!"POST".equalsIgnoreCase(request.getMethod())
                        || (!LOGIN_PATH.equals(uri)
                        && !MENTOR_LOGIN_PATH.equals(uri)
                        && !VERIFY_EMAIL_PATH.equals(uri)
                        && !RESEND_VERIFICATION_PATH.equals(uri)
                        && !FORGOT_PASSWORD_PATH.equals(uri)
                        && !RESET_PASSWORD_PATH.equals(uri))) {
                    filterChain.doFilter(request, response);
                    return;
                }

                byte[] body = request.getInputStream().readNBytes(MAX_CACHED_LOGIN_BODY_BYTES + 1);
                if (body.length > MAX_CACHED_LOGIN_BODY_BYTES) {
                    response.sendError(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, "Request body too large");
                    return;
                }
                request.setAttribute(RateLimitInterceptor.CACHED_LOGIN_BODY_ATTR, body);
                filterChain.doFilter(new CachedBodyHttpServletRequest(request, body), response);
            }
        });
        registration.addUrlPatterns(
                LOGIN_PATH,
                MENTOR_LOGIN_PATH,
                VERIFY_EMAIL_PATH,
                RESEND_VERIFICATION_PATH,
                FORGOT_PASSWORD_PATH,
                RESET_PASSWORD_PATH
        );
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
        return registration;
    }

    private static final class CachedBodyHttpServletRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        CachedBodyHttpServletRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream bais = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public boolean isFinished() {
                    return bais.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener readListener) {
                    // Not used for synchronous servlet reads
                }

                @Override
                public int read() {
                    return bais.read();
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            String encoding = getCharacterEncoding() != null ? getCharacterEncoding() : StandardCharsets.UTF_8.name();
            try {
                return new BufferedReader(new InputStreamReader(getInputStream(), encoding));
            } catch (IOException ex) {
                throw new IllegalStateException("Failed to create reader for cached login body", ex);
            }
        }
    }
}
