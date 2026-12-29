package com.aiupskillingplatform.ratelimit;

import jakarta.annotation.PostConstruct;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

@Data
@ConfigurationProperties(prefix = "app.rate-limit")
public class RateLimitProperties {

    private static final Set<String> VALID_METHODS = Set.of(
            "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"
    );
    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "^((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$"
    );
    private static final Pattern IPV6_PATTERN = Pattern.compile(
            "^[0-9a-fA-F:]+$"
    );

    private boolean enabled = true;
    private boolean failClosed = true;
    private List<String> trustedProxies = new ArrayList<>();
    private Map<String, Rule> rules = defaultRules();

    public enum KeyType {
        IP,
        IP_AND_EMAIL,
        SESSION_OR_IP,
        USER
    }

    @Data
    public static class Rule {
        private String method;
        private String pattern;
        private long limit;
        private long windowSeconds;
        private KeyType keyType;

        public Rule() {}

        public Rule(String method, String pattern, long limit, long windowSeconds, KeyType keyType) {
            this.method = method;
            this.pattern = pattern;
            this.limit = limit;
            this.windowSeconds = windowSeconds;
            this.keyType = keyType;
        }
    }

    @PostConstruct
    public void validate() {
        if (trustedProxies == null) {
            throw new IllegalArgumentException("app.rate-limit.trusted-proxies must not be null");
        }
        for (String proxy : trustedProxies) {
            if (!isValidIpLiteral(proxy)) {
                throw new IllegalArgumentException(
                        "Invalid trusted proxy IP in app.rate-limit.trusted-proxies: '" + proxy + "'"
                );
            }
        }

        if (!enabled) {
            return;
        }

        if (rules == null || rules.isEmpty()) {
            throw new IllegalArgumentException("app.rate-limit.rules must not be empty when rate limiting is enabled");
        }

        for (Map.Entry<String, Rule> entry : rules.entrySet()) {
            String key = entry.getKey();
            Rule rule = entry.getValue();
            if (key == null || key.isBlank()) {
                throw new IllegalArgumentException("Rate limit rule key must not be blank");
            }
            if (rule == null) {
                throw new IllegalArgumentException("Rate limit rule '" + key + "' must not be null");
            }
            if (rule.getMethod() == null || !VALID_METHODS.contains(rule.getMethod().trim().toUpperCase())) {
                throw new IllegalArgumentException(
                        "Invalid HTTP method for rate limit rule '" + key + "': " + rule.getMethod()
                );
            }
            if (rule.getPattern() == null || rule.getPattern().isBlank() || !rule.getPattern().startsWith("/")) {
                throw new IllegalArgumentException(
                        "Invalid route pattern for rate limit rule '" + key + "': " + rule.getPattern()
                );
            }
            if (rule.getKeyType() == null) {
                throw new IllegalArgumentException("KeyType must not be null for rate limit rule '" + key + "'");
            }
            if (rule.getLimit() <= 0) {
                throw new IllegalArgumentException(
                        "Limit must be positive for rate limit rule '" + key + "': " + rule.getLimit()
                );
            }
            if (rule.getWindowSeconds() <= 0) {
                throw new IllegalArgumentException(
                        "Window duration must be positive for rate limit rule '" + key + "': " + rule.getWindowSeconds()
                );
            }
        }
    }

    public static boolean isValidIpLiteral(String ip) {
        if (ip == null || ip.isBlank()) {
            return false;
        }
        String trimmed = ip.trim();
        return IPV4_PATTERN.matcher(trimmed).matches()
                || (trimmed.contains(":") && IPV6_PATTERN.matcher(trimmed).matches());
    }

    private static Map<String, Rule> defaultRules() {
        Map<String, Rule> defaults = new LinkedHashMap<>();
        // defaults.put("auth-login", new Rule("POST", "/api/auth/login", 5, 60, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-login-ip", new Rule("POST", "/api/auth/login", 60, 60, KeyType.IP));
        // defaults.put("auth-register", new Rule("POST", "/api/auth/register", 3, 3600, KeyType.IP));
        // defaults.put("auth-mentor-login", new Rule("POST", "/api/auth/mentor/login", 5, 60, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-mentor-login-ip", new Rule("POST", "/api/auth/mentor/login", 60, 60, KeyType.IP));
        // defaults.put("auth-mentor-register", new Rule("POST", "/api/auth/mentor/register", 3, 3600, KeyType.IP));
        // defaults.put("auth-refresh", new Rule("POST", "/api/auth/refresh", 20, 60, KeyType.SESSION_OR_IP));
        // defaults.put("auth-oauth2-exchange", new Rule("POST", "/api/auth/oauth2/exchange", 10, 60, KeyType.IP));
        // defaults.put("auth-resend-verification-ip-email", new Rule("POST", "/api/auth/resend-verification", 3, 300, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-resend-verification-ip", new Rule("POST", "/api/auth/resend-verification", 15, 3600, KeyType.IP));
        // defaults.put("auth-password-forgot-ip-email", new Rule("POST", "/api/auth/password/forgot", 3, 300, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-password-forgot-ip", new Rule("POST", "/api/auth/password/forgot", 15, 3600, KeyType.IP));
        // defaults.put("auth-verify-email-ip-email", new Rule("POST", "/api/auth/verify-email", 10, 300, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-verify-email-ip", new Rule("POST", "/api/auth/verify-email", 30, 3600, KeyType.IP));
        // defaults.put("auth-password-reset", new Rule("POST", "/api/auth/password/reset", 5, 900, KeyType.IP_AND_EMAIL));
        // defaults.put("auth-password-reset-ip", new Rule("POST", "/api/auth/password/reset", 30, 3600, KeyType.IP));
        // defaults.put("github-verify-start", new Rule("POST", "/api/github/verify/start", 3, 600, KeyType.USER));
        // defaults.put("github-verify-submit", new Rule("POST", "/api/github/verify/{sessionId}/submit", 10, 600, KeyType.USER));
        defaults.put("revision-roadmap-milestone-failed", new Rule("POST", "/api/revision-roadmaps/milestone-failed", 3, 900, KeyType.USER));
        defaults.put("milestone-submit", new Rule("POST", "/api/milestones/{attemptId}/submit", 5, 600, KeyType.USER));
        defaults.put("milestone-save-answer", new Rule("PATCH", "/api/milestones/{attemptId}/answers/{questionId}", 60, 60, KeyType.USER));
        defaults.put("assessment-answers", new Rule("POST", "/api/tracks/{trackSlug}/assessment/answers", 60, 60, KeyType.USER));
        return defaults;
    }
}
