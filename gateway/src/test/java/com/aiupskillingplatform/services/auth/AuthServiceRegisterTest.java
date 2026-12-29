package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.dto.auth.RegisterRequest;
import com.aiupskillingplatform.dto.auth.RegisterResponse;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.UserRepository;
import com.aiupskillingplatform.security.CachedUserLookupService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceRegisterTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private JwtService jwtService;

    @Mock
    private CachedUserLookupService cachedUserLookupService;

    @Mock
    private UserSessionService userSessionService;

    @Mock
    private OtpService otpService;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);
    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(
                userRepository,
                passwordEncoder,
                jwtService,
                cachedUserLookupService,
                userSessionService,
                otpService
        );
    }

    @Test
    void register_normalizesEmailAndThrows409OnDataIntegrityViolation() {
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.empty());
        when(userRepository.saveAndFlush(any(User.class)))
                .thenThrow(new DataIntegrityViolationException("duplicate key value violates unique constraint"));

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> authService.register(new RegisterRequest("  User@Example.COM ", "Password123!", "Test User"))
        );

        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        assertEquals("An account with this email already exists. Please log in instead.", ex.getReason());
        verify(cachedUserLookupService, never()).evictUser(any());
        verifyNoInteractions(otpService);
    }

    @Test
    void register_simultaneousRequestsWithSameEmail_oneSucceedsAndOneReturns409() throws Exception {
        when(userRepository.findByEmail("race@example.com")).thenReturn(Optional.empty());
        AtomicInteger insertAttempts = new AtomicInteger(0);
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(inv -> {
            if (insertAttempts.incrementAndGet() == 1) {
                User user = inv.getArgument(0);
                user.setId(UUID.randomUUID());
                return user;
            }
            throw new DataIntegrityViolationException("duplicate key value violates unique constraint");
        });

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);

        try {
            Future<Object> f1 = pool.submit(() -> runRegister(ready, start));
            Future<Object> f2 = pool.submit(() -> runRegister(ready, start));
            ready.await();
            start.countDown();

            List<Object> outcomes = List.of(f1.get(), f2.get());
            long successes = outcomes.stream().filter(RegisterResponse.class::isInstance).count();
            long conflicts = outcomes.stream()
                    .filter(ResponseStatusException.class::isInstance)
                    .map(ResponseStatusException.class::cast)
                    .filter(e -> e.getStatusCode() == HttpStatus.CONFLICT)
                    .count();

            assertEquals(1, successes);
            assertEquals(1, conflicts);
        } finally {
            pool.shutdownNow();
        }
    }

    private Object runRegister(CountDownLatch ready, CountDownLatch start) {
        ready.countDown();
        try {
            start.await();
            return authService.register(new RegisterRequest("Race@Example.com", "Password123!", "Race User"));
        } catch (ResponseStatusException ex) {
            return ex;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new RuntimeException(ex);
        }
    }
}
