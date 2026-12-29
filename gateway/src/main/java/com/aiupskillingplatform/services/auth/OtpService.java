package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.entities.OtpVerification;
import com.aiupskillingplatform.enums.OtpPurpose;
import com.aiupskillingplatform.repositories.OtpVerificationRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@EnableConfigurationProperties(OtpProperties.class)
public class OtpService {

    private static final String HMAC_ALGORITHM = "HmacSHA256";
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final OtpVerificationRepository otpRepository;
    private final EmailService emailService;
    private final OtpProperties properties;
    private final Clock clock;

    @Autowired
    public OtpService(
            OtpVerificationRepository otpRepository,
            EmailService emailService,
            OtpProperties properties
    ) {
        this(otpRepository, emailService, properties, Clock.systemUTC());
    }

    OtpService(
            OtpVerificationRepository otpRepository,
            EmailService emailService,
            OtpProperties properties,
            Clock clock
    ) {
        this.otpRepository = otpRepository;
        this.emailService = emailService;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    public void sendOtp(String rawEmail, OtpPurpose purpose) {
        ensureEnabled();
        String email = normalizeEmail(rawEmail);
        if (purpose == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "OTP purpose is required");
        }

        Instant now = clock.instant();
        Optional<OtpVerification> activeOpt = otpRepository.findActiveForUpdate(email, purpose);
        if (activeOpt.isPresent()) {
            OtpVerification active = activeOpt.get();
            Instant cooldownEnd = active.getCreatedAt().plusSeconds(properties.getResendCooldownSeconds());
            if (now.isBefore(cooldownEnd)) {
                long retryAfter = Math.max(1L, Duration.between(now, cooldownEnd).getSeconds());
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Please wait " + retryAfter + " seconds before requesting a new verification code"
                );
            }
            active.setInvalidatedAt(now);
            otpRepository.saveAndFlush(active);
        }

        String otpCode = generateNumericOtp();
        UUID recordId = UUID.randomUUID();

        OtpVerification verification = new OtpVerification();
        verification.setId(recordId);
        verification.setEmail(email);
        verification.setPurpose(purpose);
        verification.setOtpHash(computeHmacHex(email, purpose, recordId, otpCode));
        verification.setFailedAttempts(0);
        verification.setMaxAttempts(properties.getMaxAttempts());
        verification.setCreatedAt(now);
        verification.setExpiresAt(now.plusSeconds(properties.getExpirationSeconds()));

        try {
            otpRepository.saveAndFlush(verification);
        } catch (DataIntegrityViolationException ex) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "An OTP request is already being processed. Please wait before trying again.",
                    ex
            );
        }

        int expirationMinutes = (int) Math.max(1L, properties.getExpirationSeconds() / 60L);
        emailService.sendOtpEmail(email, purpose, otpCode, expirationMinutes);
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public void verifyOtp(String rawEmail, OtpPurpose purpose, String rawCode) {
        ensureEnabled();
        String email = normalizeEmail(rawEmail);
        if (purpose == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "OTP purpose is required");
        }
        String code = rawCode == null ? "" : rawCode.trim();
        if (!code.matches("^\\d{6}$")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Verification code must be a 6-digit number");
        }

        Instant now = clock.instant();
        OtpVerification verification = otpRepository.findActiveForUpdate(email, purpose)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Invalid or expired verification code"
                ));

        if (!verification.getExpiresAt().isAfter(now)) {
            verification.setInvalidatedAt(now);
            otpRepository.saveAndFlush(verification);
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Verification code has expired. Please request a new one."
            );
        }

        if (verification.getFailedAttempts() >= verification.getMaxAttempts()) {
            verification.setInvalidatedAt(now);
            otpRepository.saveAndFlush(verification);
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Maximum verification attempts exceeded. Please request a new code."
            );
        }

        String candidateHash = computeHmacHex(email, purpose, verification.getId(), code);
        boolean matches = constantTimeEquals(verification.getOtpHash(), candidateHash);

        if (!matches) {
            int updatedAttempts = verification.getFailedAttempts() + 1;
            verification.setFailedAttempts(updatedAttempts);
            if (updatedAttempts >= verification.getMaxAttempts()) {
                verification.setInvalidatedAt(now);
                otpRepository.saveAndFlush(verification);
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Maximum verification attempts exceeded. Please request a new code."
                );
            }
            otpRepository.saveAndFlush(verification);
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid verification code"
            );
        }

        int updated = otpRepository.consumeIfActive(verification.getId(), now);
        if (updated != 1) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid or expired verification code"
            );
        }
        verification.setConsumedAt(now);
    }

    String computeHmacHex(String normalizedEmail, OtpPurpose purpose, UUID recordId, String otpCode) {
        String secret = properties.getSecret();
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException("APP_OTP_SECRET (app.otp.secret) is not configured");
        }
        String payload = normalizedEmail + ":" + purpose.name() + ":" + recordId + ":" + otpCode;
        try {
            Mac mac = Mac.getInstance(HMAC_ALGORITHM);
            SecretKeySpec keySpec = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_ALGORITHM);
            mac.init(keySpec);
            byte[] digest = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException | InvalidKeyException ex) {
            throw new IllegalStateException("Failed to compute OTP HMAC", ex);
        }
    }

    static String generateNumericOtp() {
        return String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
    }

    static boolean constantTimeEquals(String expectedHex, String actualHex) {
        if (expectedHex == null || actualHex == null) {
            return false;
        }
        return MessageDigest.isEqual(
                expectedHex.getBytes(StandardCharsets.UTF_8),
                actualHex.getBytes(StandardCharsets.UTF_8)
        );
    }

    private void ensureEnabled() {
        if (!properties.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "OTP service is currently disabled");
        }
    }

    private String normalizeEmail(String rawEmail) {
        if (rawEmail == null || rawEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email is required");
        }
        return rawEmail.trim().toLowerCase(Locale.ROOT);
    }
}
