package com.aiupskillingplatform.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Configuration;

@Slf4j
@Configuration
public class CacheConfig implements CachingConfigurer {

    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override public void handleCacheGetError(RuntimeException e, Cache c, Object k) { log.warn("Cache GET error [{}]: {}", k, e.getMessage()); }
            @Override public void handleCachePutError(RuntimeException e, Cache c, Object k, Object v) { log.warn("Cache PUT error [{}]: {}", k, e.getMessage()); }
            @Override public void handleCacheEvictError(RuntimeException e, Cache c, Object k) { log.warn("Cache EVICT error [{}]: {}", k, e.getMessage()); }
            @Override public void handleCacheClearError(RuntimeException e, Cache c) { log.warn("Cache CLEAR error: {}", e.getMessage()); }
        };
    }
}
