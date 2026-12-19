package com.aiupskillingplatform.ratelimit;

import com.aiupskillingplatform.dto.dag.ApiErrorResponse;
import com.aiupskillingplatform.services.auth.UserSessionService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Spring MVC HandlerInterceptor enforcing Redis-backed fixed-window rate limits
 * on selected public and authenticated endpoints.
 */
@Slf4j
public class RateLimitInterceptor implements HandlerInterceptor {

    public static final String CACHED_LOGIN_BODY_ATTR = "RATE_LIMIT_CACHED_LOGIN_BODY";
    private static final String REFRESH_COOKIE = "refresh_token";

    private final RateLimitProperties properties;
    private final RateLimiterService rateLimiterService;
    private final UserSessionService userSessionService;
    private final ObjectMapper objectMapper;

    public RateLimitInterceptor(
            RateLimitProperties properties,
            RateLimiterService rateLimiterService,
            UserSessionService userSessionService,
            ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.rateLimiterService = rateLimiterService;
        this.userSessionService = userSessionService;
        this.objectMapper = objectMapper;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (!properties.isEnabled() || !(handler instanceof HandlerMethod)) {
            return true;
        }

        List<Map.Entry<String, RateLimitProperties.Rule>> matchedRules = matchRules(request);
        if (matchedRules.isEmpty()) {
            return true;
        }

        RateLimiterService.RateLimitDecision tightestDecision = null;

        for (Map.Entry<String, RateLimitProperties.Rule> matched : matchedRules) {
            String ruleKey = matched.getKey();
            RateLimitProperties.Rule rule = matched.getValue();
            String identity = resolveIdentity(request, rule.getKeyType());

            RateLimiterService.RateLimitDecision decision;
            try {
                if (rateLimiterService == null) {
                    throw new IllegalStateException("RateLimiterService is unavailable");
                }
                decision = rateLimiterService.check(ruleKey, identity, rule.getLimit(), rule.getWindowSeconds());
            } catch (RuntimeException ex) {
                log.error("Redis rate-limit check failed for rule [{}]: {}", ruleKey, ex.getMessage());
                if (properties.isFailClosed()) {
                    writeErrorResponse(
                            response,
                            HttpStatus.SERVICE_UNAVAILABLE,
                            "Rate limiting service is temporarily unavailable. Please try again shortly.",
                            request.getRequestURI(),
                            30L,
                            null
                    );
                    return false;
                }
                return true;
            }

            if (!decision.allowed()) {
                writeErrorResponse(
                        response,
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Too many requests. Please try again in " + decision.retryAfterSeconds() + " seconds.",
                        request.getRequestURI(),
                        decision.retryAfterSeconds(),
                        decision
                );
                return false;
            }

            if (tightestDecision == null || decision.remaining() < tightestDecision.remaining()) {
                tightestDecision = decision;
            }
        }

        if (tightestDecision != null) {
            response.setHeader("X-RateLimit-Limit", String.valueOf(tightestDecision.limit()));
            response.setHeader("X-RateLimit-Remaining", String.valueOf(tightestDecision.remaining()));
        }

        return true;
    }

    private List<Map.Entry<String, RateLimitProperties.Rule>> matchRules(HttpServletRequest request) {
        String method = request.getMethod();
        Object patternAttr = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        String routePattern = patternAttr != null ? patternAttr.toString() : request.getRequestURI();

        List<Map.Entry<String, RateLimitProperties.Rule>> matched = new ArrayList<>();
        for (Map.Entry<String, RateLimitProperties.Rule> entry : properties.getRules().entrySet()) {
            RateLimitProperties.Rule rule = entry.getValue();
            if (rule.getMethod() != null
                    && rule.getPattern() != null
                    && rule.getMethod().equalsIgnoreCase(method)
                    && rule.getPattern().equals(routePattern)) {
                matched.add(entry);
            }
        }
        return matched;
    }

    private String resolveIdentity(HttpServletRequest request, RateLimitProperties.KeyType keyType) {
        return switch (keyType) {
            case IP -> resolveClientIp(request);
            case IP_AND_EMAIL -> resolveClientIp(request) + ":" + extractNormalizedEmail(request);
            case SESSION_OR_IP -> {
                String rawRefreshToken = extractCookie(request, REFRESH_COOKIE);
                UUID sessionId = userSessionService.extractSessionIdFromRawRefreshToken(rawRefreshToken);
                yield sessionId != null ? "session:" + sessionId : "ip:" + resolveClientIp(request);
            }
            case USER -> {
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.isAuthenticated() && !(auth instanceof AnonymousAuthenticationToken)) {
                    yield auth.getName().trim().toLowerCase(Locale.ROOT);
                }
                yield "ip:" + resolveClientIp(request);
            }
        };
    }

    /**
     * Resolves the client IP safely. X-Forwarded-For is ignored unless request.getRemoteAddr()
     * is an explicitly configured trusted proxy. When trusted, walks X-Forwarded-For from right
     * to left and returns the first non-trusted valid IP literal so client-prepended entries
     * cannot spoof the rate-limit key.
     */
    private String resolveClientIp(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return "unknown";
        }

        if (!properties.getTrustedProxies().contains(remoteAddr)) {
            return remoteAddr;
        }

        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded == null || forwarded.isBlank()) {
            return remoteAddr;
        }

        String[] hops = forwarded.split(",");
        for (int i = hops.length - 1; i >= 0; i--) {
            String candidate = hops[i].trim();
            if (!RateLimitProperties.isValidIpLiteral(candidate)) {
                return remoteAddr;
            }
            if (!properties.getTrustedProxies().contains(candidate)) {
                return candidate;
            }
        }
        return remoteAddr;
    }

    private String extractNormalizedEmail(HttpServletRequest request) {
        Object cached = request.getAttribute(CACHED_LOGIN_BODY_ATTR);
        if (!(cached instanceof byte[] bodyBytes) || bodyBytes.length == 0) {
            return "_missing";
        }
        try {
            JsonNode root = objectMapper.readTree(bodyBytes);
            String email = root.path("email").asText("");
            String normalized = email.trim().toLowerCase(Locale.ROOT);
            return normalized.isBlank() ? "_missing" : normalized;
        } catch (IOException ex) {
            return "_invalid";
        }
    }

    private String extractCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private void writeErrorResponse(
            HttpServletResponse response,
            HttpStatus status,
            String message,
            String path,
            long retryAfterSeconds,
            RateLimiterService.RateLimitDecision decision
    ) throws IOException {
        response.setStatus(status.value());
        response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
        if (decision != null) {
            response.setHeader("X-RateLimit-Limit", String.valueOf(decision.limit()));
            response.setHeader("X-RateLimit-Remaining", "0");
        }
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        ApiErrorResponse error = ApiErrorResponse.of(status.value(), status.getReasonPhrase(), message, path);
        objectMapper.writeValue(response.getWriter(), error);
    }
}
