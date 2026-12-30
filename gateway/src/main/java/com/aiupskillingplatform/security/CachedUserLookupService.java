package com.aiupskillingplatform.security;

import com.aiupskillingplatform.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.Locale;
import java.util.Set;

@Slf4j
@Service
@RequiredArgsConstructor
public class CachedUserLookupService {

    public static final String USER_AUTH_CACHE = "userAuth";

    private final UserRepository userRepository;
    private final CacheManager cacheManager;

    @Cacheable(
            cacheNames = USER_AUTH_CACHE,
            key = "#email != null ? #email.trim().toLowerCase(T(java.util.Locale).ROOT) : ''",
            unless = "#result == null"
    )
    @Transactional(readOnly = true)
    public CachedAuthUser findByEmail(String email) {
        if (email == null || email.isBlank()) {
            return null;
        }
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        return userRepository.findByEmail(normalizedEmail)
                .map(user -> new CachedAuthUser(
                        user.getId(),
                        user.getEmail(),
                        user.resolvePrimaryRole(),
                        Set.copyOf(user.getEffectiveRoles()),
                        user.getStatus()
                ))
                .orElse(null);
    }

    public void evictUser(String email) {
        if (email == null || email.isBlank()) {
            return;
        }
        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        Runnable evict = () -> {
            try {
                Cache cache = cacheManager != null ? cacheManager.getCache(USER_AUTH_CACHE) : null;
                if (cache != null) {
                    cache.evictIfPresent(normalizedEmail);
                }
            } catch (RuntimeException e) {
                log.warn("Cache EVICT error [{}:{}]: {}", USER_AUTH_CACHE, normalizedEmail, e.getMessage());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    evict.run();
                }
            });
        } else {
            evict.run();
        }
    }
}
