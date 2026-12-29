package com.aiupskillingplatform.config;

import com.aiupskillingplatform.security.CachedUserLookupService;
import com.aiupskillingplatform.services.dag.SkillGraphCacheService;
import com.aiupskillingplatform.services.roadmap.MentorRoadmapCacheService;
import com.aiupskillingplatform.services.roadmap.RoadmapStructureCacheService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@Configuration
public class CacheConfig implements CachingConfigurer {

    @Bean
    public RedisCacheManager cacheManager(
            RedisConnectionFactory connectionFactory,
            @Value("${app.cache.ttl.default:6h}") Duration defaultTtl,
            @Value("${app.cache.ttl.static-skill-graph:6h}") Duration staticSkillGraphTtl,
            @Value("${app.cache.ttl.skill-graph-topo:6h}") Duration skillGraphTopoTtl,
            @Value("${app.cache.ttl.skill-graph-edges:6h}") Duration skillGraphEdgesTtl,
            @Value("${app.cache.ttl.roadmap-structure:12h}") Duration roadmapStructureTtl,
            @Value("${app.cache.ttl.mentor-roadmap-structure:6h}") Duration mentorRoadmapStructureTtl,
            @Value("${app.cache.ttl.user-auth:5m}") Duration userAuthTtl
    ) {
        RedisCacheConfiguration defaults = RedisCacheConfiguration.defaultCacheConfig(getClass().getClassLoader())
                .entryTtl(defaultTtl)
                .disableCachingNullValues();

        Map<String, RedisCacheConfiguration> perCache = new HashMap<>();
        perCache.put(SkillGraphCacheService.STATIC_SKILL_GRAPH_CACHE, defaults.entryTtl(staticSkillGraphTtl));
        perCache.put(SkillGraphCacheService.TOPO_CACHE, defaults.entryTtl(skillGraphTopoTtl));
        perCache.put(SkillGraphCacheService.EDGES_CACHE, defaults.entryTtl(skillGraphEdgesTtl));
        perCache.put(RoadmapStructureCacheService.ROADMAP_STRUCTURE_CACHE, defaults.entryTtl(roadmapStructureTtl));
        perCache.put(MentorRoadmapCacheService.MENTOR_ROADMAP_CACHE, defaults.entryTtl(mentorRoadmapStructureTtl));
        perCache.put(CachedUserLookupService.USER_AUTH_CACHE, defaults.entryTtl(userAuthTtl));

        return RedisCacheManager.builder(connectionFactory)
                .cacheDefaults(defaults)
                .withInitialCacheConfigurations(perCache)
                .build();
    }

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