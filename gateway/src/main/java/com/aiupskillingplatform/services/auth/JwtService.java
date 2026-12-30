package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.Role;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;

@Service
public class JwtService {

    public static final String CLAIM_SESSION_ID = "sid";
    public static final String CLAIM_USER_ID = "uid";
    public static final String CLAIM_ROLE = "role";
    public static final String CLAIM_ROLES = "roles";

    private final SecretKey secretKey;
    private final long expirationMs;

    public JwtService(
            @Value("${jwt.secret}") String secret,
            @Value("${jwt.expiration-ms}") long expirationMs
    ) {
        this.secretKey = Keys.hmacShaKeyFor(
                Decoders.BASE64.decode(secret)
        );

        this.expirationMs = expirationMs;
    }

    public long getExpirationSeconds() {
        return Math.max(1L, expirationMs / 1000L);
    }

    public String generateAccessToken(User user, UUID sessionId) {
        Instant now = Instant.now();

        return Jwts.builder()
                .subject(user.getEmail())
                .claim(CLAIM_SESSION_ID, sessionId.toString())
                .claim(CLAIM_USER_ID, user.getId().toString())
                .claim(CLAIM_ROLE, user.resolvePrimaryRole().name())
                .claim(CLAIM_ROLES, user.getEffectiveRoles().stream().map(Role::name).toList())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(expirationMs)))
                .signWith(secretKey)
                .compact();
    }

    public List<String> extractRoles(String token) {
        Object rawRoles = extractClaims(token).get(CLAIM_ROLES);
        if (rawRoles instanceof List<?> list) {
            return list.stream().map(String::valueOf).toList();
        }
        String singleRole = extractClaims(token).get(CLAIM_ROLE, String.class);
        return singleRole != null && !singleRole.isBlank() ? List.of(singleRole) : List.of();
    }

    public String extractUsername(String token) {
        return extractClaims(token).getSubject();
    }

    public UUID extractSessionId(String token) {
        return parseUuidClaim(extractClaims(token).get(CLAIM_SESSION_ID, String.class));
    }

    public UUID extractSessionIdAllowExpired(String token) {
        if (token == null || token.isBlank()) {
            return null;
        }
        try {
            return parseUuidClaim(extractClaims(token).get(CLAIM_SESSION_ID, String.class));
        } catch (ExpiredJwtException ex) {
            return parseUuidClaim(ex.getClaims().get(CLAIM_SESSION_ID, String.class));
        } catch (JwtException | IllegalArgumentException ex) {
            return null;
        }
    }

    public boolean isTokenValid(String token, UserDetails userDetails) {
        Claims claims = extractClaims(token);
        String username = claims.getSubject();
        UUID sessionId = parseUuidClaim(claims.get(CLAIM_SESSION_ID, String.class));

        return username != null
                && username.equals(userDetails.getUsername())
                && sessionId != null
                && claims.getExpiration() != null
                && claims.getExpiration().after(new Date());
    }

    private UUID parseUuidClaim(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private Claims extractClaims(String token) {
        return Jwts.parser()
                .verifyWith(secretKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}