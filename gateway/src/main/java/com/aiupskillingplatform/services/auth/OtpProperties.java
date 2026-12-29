package com.aiupskillingplatform.services.auth;

import jakarta.annotation.PostConstruct;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.charset.StandardCharsets;

@Data
@ConfigurationProperties(prefix = "app.otp")
public class OtpProperties {

    private static final int MIN_SECRET_BYTES = 32;

    private boolean enabled = false;
    private String secret;
    private long expirationSeconds = 600;
    private int maxAttempts = 5;
    private long resendCooldownSeconds = 60;

    @PostConstruct
    public void validate() {
        if (!enabled) {
            return;
        }
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("APP_OTP_SECRET (app.otp.secret) must be configured when app.otp.enabled=true");
        }
        if (secret.getBytes(StandardCharsets.UTF_8).length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "APP_OTP_SECRET (app.otp.secret) must be at least " + MIN_SECRET_BYTES + " bytes"
            );
        }
        if (expirationSeconds <= 0) {
            throw new IllegalArgumentException("app.otp.expiration-seconds must be positive");
        }
        if (maxAttempts <= 0) {
            throw new IllegalArgumentException("app.otp.max-attempts must be positive");
        }
        if (resendCooldownSeconds < 0) {
            throw new IllegalArgumentException("app.otp.resend-cooldown-seconds must not be negative");
        }
    }
}
