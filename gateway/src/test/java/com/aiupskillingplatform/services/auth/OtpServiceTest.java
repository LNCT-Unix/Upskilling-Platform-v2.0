package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.entities.OtpVerification;
import com.aiupskillingplatform.enums.OtpPurpose;
import com.aiupskillingplatform.repositories.OtpVerificationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OtpServiceTest {

    private static final String TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

    @Mock
    private OtpVerificationRepository otpRepository;

    @Mock
    private EmailService emailService;

    private OtpProperties properties;
    private Instant now;
    private Clock clock;
    private OtpService otpService;

    @BeforeEach
    void setUp() {
        properties = new OtpProperties();
        properties.setEnabled(true);
        properties.setSecret(TEST_SECRET);
        properties.setExpirationSeconds(600);
        properties.setMaxAttempts(5);
        properties.setResendCooldownSeconds(60);
        properties.validate();

        now = Instant.parse("2026-12-29T12:00:00Z");
        clock = Clock.fixed(now, ZoneOffset.UTC);
        otpService = new OtpService(otpRepository, emailService, properties, clock);
    }

    @Test
    void generateNumericOtp_producesSixDigitNumericStrings() {
        for (int i = 0; i < 50; i++) {
            String otp = OtpService.generateNumericOtp();
            assertNotNull(otp);
            assertTrue(otp.matches("^\\d{6}$"), "OTP must be 6 digits: " + otp);
        }
    }

    @Test
    void sendOtp_storesHmacHashNotPlaintextAndSendsEmail() {
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.empty());
        when(otpRepository.saveAndFlush(any(OtpVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        otpService.sendOtp("  User@Example.COM ", OtpPurpose.EMAIL_VERIFICATION);

        ArgumentCaptor<OtpVerification> entityCaptor = ArgumentCaptor.forClass(OtpVerification.class);
        verify(otpRepository).saveAndFlush(entityCaptor.capture());

        ArgumentCaptor<String> codeCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService).sendOtpEmail(
                eq("user@example.com"),
                eq(OtpPurpose.EMAIL_VERIFICATION),
                codeCaptor.capture(),
                eq(10)
        );

        String plaintextCode = codeCaptor.getValue();
        OtpVerification saved = entityCaptor.getValue();

        assertTrue(plaintextCode.matches("^\\d{6}$"));
        assertNotNull(saved.getId());
        assertEquals("user@example.com", saved.getEmail());
        assertEquals(OtpPurpose.EMAIL_VERIFICATION, saved.getPurpose());
        assertEquals(0, saved.getFailedAttempts());
        assertEquals(5, saved.getMaxAttempts());
        assertEquals(now.plusSeconds(600), saved.getExpiresAt());
        assertNull(saved.getConsumedAt());
        assertNull(saved.getInvalidatedAt());

        assertNotNull(saved.getOtpHash());
        assertEquals(64, saved.getOtpHash().length());
        assertFalse(saved.getOtpHash().contains(plaintextCode));
        assertEquals(
                otpService.computeHmacHex("user@example.com", OtpPurpose.EMAIL_VERIFICATION, saved.getId(), plaintextCode),
                saved.getOtpHash()
        );
        assertNotEquals(
                otpService.computeHmacHex("other@example.com", OtpPurpose.EMAIL_VERIFICATION, saved.getId(), plaintextCode),
                saved.getOtpHash()
        );
        assertNotEquals(
                otpService.computeHmacHex("user@example.com", OtpPurpose.PASSWORD_RESET, saved.getId(), plaintextCode),
                saved.getOtpHash()
        );
    }

    @Test
    void verifyOtp_correctCode_consumesOtpAndPreventsReuse() {
        OtpVerification record = activeRecord("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456", now);
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.of(record))
                .thenReturn(Optional.empty());
        when(otpRepository.consumeIfActive(record.getId(), now)).thenReturn(1);

        otpService.verifyOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456");

        assertEquals(now, record.getConsumedAt());

        ResponseStatusException reuseEx = assertThrows(
                ResponseStatusException.class,
                () -> otpService.verifyOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456")
        );
        assertEquals(HttpStatus.BAD_REQUEST, reuseEx.getStatusCode());
    }

    @Test
    void verifyOtp_incorrectCode_incrementsAttemptsAndEnforcesMaxAttempts() {
        OtpVerification record = activeRecord("user@example.com", OtpPurpose.PASSWORD_RESET, "654321", now);
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.PASSWORD_RESET))
                .thenAnswer(inv -> record.getInvalidatedAt() == null ? Optional.of(record) : Optional.empty());
        when(otpRepository.saveAndFlush(any(OtpVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        for (int i = 1; i <= 4; i++) {
            ResponseStatusException ex = assertThrows(
                    ResponseStatusException.class,
                    () -> otpService.verifyOtp("user@example.com", OtpPurpose.PASSWORD_RESET, "000000")
            );
            assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
            assertEquals(i, record.getFailedAttempts());
            assertNull(record.getInvalidatedAt());
        }

        // 5th failed attempt locks/invalidates the OTP with 429
        ResponseStatusException maxEx = assertThrows(
                ResponseStatusException.class,
                () -> otpService.verifyOtp("user@example.com", OtpPurpose.PASSWORD_RESET, "000000")
        );
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, maxEx.getStatusCode());
        assertEquals(5, record.getFailedAttempts());
        assertNotNull(record.getInvalidatedAt());

        // Even the correct code is now rejected
        ResponseStatusException afterMaxEx = assertThrows(
                ResponseStatusException.class,
                () -> otpService.verifyOtp("user@example.com", OtpPurpose.PASSWORD_RESET, "654321")
        );
        assertEquals(HttpStatus.BAD_REQUEST, afterMaxEx.getStatusCode());
    }

    @Test
    void verifyOtp_expiredCode_rejectsAndInvalidates() {
        Instant created = now.minusSeconds(601);
        OtpVerification record = activeRecord("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456", created);
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.of(record));
        when(otpRepository.saveAndFlush(any(OtpVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> otpService.verifyOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456")
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        assertNotNull(record.getInvalidatedAt());
        assertNull(record.getConsumedAt());
    }

    @Test
    void sendOtp_withinCooldown_throws429WithoutInvalidating() {
        Instant created = now.minusSeconds(30);
        OtpVerification active = activeRecord("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456", created);
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.of(active));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> otpService.sendOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION)
        );
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, ex.getStatusCode());
        assertNull(active.getInvalidatedAt());
        verifyNoInteractions(emailService);
    }

    @Test
    void sendOtp_afterCooldown_invalidatesPreviousAndCreatesNew() {
        Instant created = now.minusSeconds(61);
        OtpVerification previous = activeRecord("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "111111", created);
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.of(previous));
        when(otpRepository.saveAndFlush(any(OtpVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        otpService.sendOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION);

        assertEquals(now, previous.getInvalidatedAt());
        verify(otpRepository, times(2)).saveAndFlush(any(OtpVerification.class));
        verify(emailService).sendOtpEmail(eq("user@example.com"), eq(OtpPurpose.EMAIL_VERIFICATION), any(), eq(10));
    }

    @Test
    void verifyOtp_concurrentRequests_onlyOneSucceeds() throws Exception {
        OtpVerification record = activeRecord("race@example.com", OtpPurpose.EMAIL_VERIFICATION, "246810", now);
        AtomicBoolean consumed = new AtomicBoolean(false);

        when(otpRepository.findActiveForUpdate("race@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.of(record));
        when(otpRepository.consumeIfActive(record.getId(), now))
                .thenAnswer(inv -> consumed.compareAndSet(false, true) ? 1 : 0);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<String> f1 = pool.submit(() -> runVerify(ready, start, "race@example.com", "246810"));
            Future<String> f2 = pool.submit(() -> runVerify(ready, start, "race@example.com", "246810"));
            ready.await();
            start.countDown();

            List<String> results = List.of(f1.get(), f2.get());
            assertEquals(1, results.stream().filter("OK"::equals).count());
            assertEquals(1, results.stream().filter("400"::equals).count());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void sendOtp_concurrentRequests_uniqueConstraintTranslatedTo429() throws Exception {
        when(otpRepository.findActiveForUpdate("race@example.com", OtpPurpose.PASSWORD_RESET))
                .thenReturn(Optional.empty());
        AtomicInteger attempts = new AtomicInteger(0);
        when(otpRepository.saveAndFlush(any(OtpVerification.class))).thenAnswer(inv -> {
            if (attempts.incrementAndGet() == 1) {
                return inv.getArgument(0);
            }
            throw new DataIntegrityViolationException("duplicate active otp");
        });

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<String> f1 = pool.submit(() -> runSend(ready, start, "race@example.com"));
            Future<String> f2 = pool.submit(() -> runSend(ready, start, "race@example.com"));
            ready.await();
            start.countDown();

            List<String> results = List.of(f1.get(), f2.get());
            assertEquals(1, results.stream().filter("OK"::equals).count());
            assertEquals(1, results.stream().filter("429"::equals).count());
            verify(emailService, times(1)).sendOtpEmail(eq("race@example.com"), eq(OtpPurpose.PASSWORD_RESET), any(), eq(10));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void sendOtp_smtpFailure_propagatesException() {
        when(otpRepository.findActiveForUpdate("user@example.com", OtpPurpose.EMAIL_VERIFICATION))
                .thenReturn(Optional.empty());
        when(otpRepository.saveAndFlush(any(OtpVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        doThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "SMTP down"))
                .when(emailService).sendOtpEmail(any(), any(), any(), anyInt());

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> otpService.sendOtp("user@example.com", OtpPurpose.EMAIL_VERIFICATION)
        );
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatusCode());
    }

    @Test
    void otpPropertiesValidation_enforcesSecretWhenEnabled() {
        OtpProperties disabled = new OtpProperties();
        disabled.setEnabled(false);
        assertDoesNotThrow(disabled::validate);

        OtpProperties missingSecret = new OtpProperties();
        missingSecret.setEnabled(true);
        missingSecret.setSecret(" ");
        assertThrows(IllegalStateException.class, missingSecret::validate);

        OtpProperties shortSecret = new OtpProperties();
        shortSecret.setEnabled(true);
        shortSecret.setSecret("too-short");
        assertThrows(IllegalStateException.class, shortSecret::validate);

        OtpProperties invalidExpiration = new OtpProperties();
        invalidExpiration.setEnabled(true);
        invalidExpiration.setSecret(TEST_SECRET);
        invalidExpiration.setExpirationSeconds(0);
        assertThrows(IllegalArgumentException.class, invalidExpiration::validate);
    }

    @Test
    void rateLimitProperties_containsOtpRulesAndValidates() {
        com.aiupskillingplatform.ratelimit.RateLimitProperties rateLimitProperties =
                new com.aiupskillingplatform.ratelimit.RateLimitProperties();
        assertDoesNotThrow(rateLimitProperties::validate);
        assertEquals(20, rateLimitProperties.getRules().get("auth-resend-verification-ip-email").getLimit());
        assertEquals(300, rateLimitProperties.getRules().get("auth-resend-verification-ip-email").getWindowSeconds());
        assertEquals(80, rateLimitProperties.getRules().get("auth-resend-verification-ip").getLimit());
        assertEquals(3600, rateLimitProperties.getRules().get("auth-resend-verification-ip").getWindowSeconds());
        assertEquals(20, rateLimitProperties.getRules().get("auth-password-forgot-ip-email").getLimit());
        assertEquals(300, rateLimitProperties.getRules().get("auth-password-forgot-ip-email").getWindowSeconds());
        assertEquals(40, rateLimitProperties.getRules().get("auth-verify-email-ip-email").getLimit());
        assertEquals(300, rateLimitProperties.getRules().get("auth-verify-email-ip-email").getWindowSeconds());
        assertEquals(120, rateLimitProperties.getRules().get("auth-verify-email-ip").getLimit());
        assertEquals(3600, rateLimitProperties.getRules().get("auth-verify-email-ip").getWindowSeconds());
        assertEquals(30, rateLimitProperties.getRules().get("auth-password-reset").getLimit());
        assertEquals(600, rateLimitProperties.getRules().get("auth-password-reset").getWindowSeconds());
    }

    private OtpVerification activeRecord(String email, OtpPurpose purpose, String code, Instant createdAt) {
        UUID id = UUID.randomUUID();
        OtpVerification record = new OtpVerification();
        record.setId(id);
        record.setEmail(email);
        record.setPurpose(purpose);
        record.setOtpHash(otpService.computeHmacHex(email, purpose, id, code));
        record.setFailedAttempts(0);
        record.setMaxAttempts(5);
        record.setCreatedAt(createdAt);
        record.setExpiresAt(createdAt.plusSeconds(600));
        return record;
    }

    private String runVerify(CountDownLatch ready, CountDownLatch start, String email, String code) throws Exception {
        ready.countDown();
        start.await();
        try {
            otpService.verifyOtp(email, OtpPurpose.EMAIL_VERIFICATION, code);
            return "OK";
        } catch (ResponseStatusException ex) {
            return String.valueOf(ex.getStatusCode().value());
        }
    }

    private String runSend(CountDownLatch ready, CountDownLatch start, String email) throws Exception {
        ready.countDown();
        start.await();
        try {
            otpService.sendOtp(email, OtpPurpose.PASSWORD_RESET);
            return "OK";
        } catch (ResponseStatusException ex) {
            return String.valueOf(ex.getStatusCode().value());
        }
    }
}
