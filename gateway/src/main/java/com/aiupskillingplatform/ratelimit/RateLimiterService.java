package com.aiupskillingplatform.ratelimit;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;

/**
 * Atomic fixed-window rate limiter backed by Redis Lua scripting (INCR + EXPIRE).
 * Identity values are SHA-256 hashed before constructing Redis keys so raw PII
 * (such as email addresses) is never stored in Redis.
 */
public class RateLimiterService {

    private static final String KEY_PREFIX = "rl:";

    private static final String FIXED_WINDOW_LUA = """
            local current = redis.call('INCR', KEYS[1])
            if current == 1 then
                redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
                return {current, tonumber(ARGV[1])}
            end
            local ttl = redis.call('TTL', KEYS[1])
            if ttl < 0 then
                redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
                ttl = tonumber(ARGV[1])
            end
            return {current, ttl}
            """;

    private final StringRedisTemplate redisTemplate;
    private final DefaultRedisScript<List> script;

    public record RateLimitDecision(boolean allowed, long limit, long remaining, long retryAfterSeconds) {}

    public RateLimiterService(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
        this.script = new DefaultRedisScript<>();
        this.script.setScriptText(FIXED_WINDOW_LUA);
        this.script.setResultType(List.class);
    }

    public RateLimitDecision check(String ruleKey, String identity, long limit, long windowSeconds) {
        String redisKey = buildRedisKey(ruleKey, identity);
        List<?> result = redisTemplate.execute(
                script,
                Collections.singletonList(redisKey),
                String.valueOf(windowSeconds)
        );

        if (result == null || result.size() < 2) {
            throw new IllegalStateException("Unexpected null or incomplete result from Redis rate-limit script");
        }

        long current = ((Number) result.get(0)).longValue();
        long ttl = ((Number) result.get(1)).longValue();
        boolean allowed = current <= limit;
        long remaining = Math.max(0L, limit - current);
        long retryAfter = allowed ? 0L : Math.max(1L, ttl);

        return new RateLimitDecision(allowed, limit, remaining, retryAfter);
    }

    static String buildRedisKey(String ruleKey, String identity) {
        return KEY_PREFIX + ruleKey + ":" + sha256Hex(identity != null ? identity : "");
    }

    static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }
}
