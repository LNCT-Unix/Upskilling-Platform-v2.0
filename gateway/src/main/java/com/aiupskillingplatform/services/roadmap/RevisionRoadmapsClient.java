package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.RevisionRoadmapPayloadDTO;
import com.aiupskillingplatform.dto.revisionroadmaps.UpdateRevisionChecklistRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

/**
 * HTTP client for the Node.js roadmap-service revision/adaptation endpoints.
 */
@Slf4j
@Component
public class RevisionRoadmapsClient {

    private final RestClient restClient;

    public RevisionRoadmapsClient(
            @Value("${roadmap.service.base-url:http://localhost:3000}") String baseUrl,
            @Value("${roadmap.service.internal-secret:my-super-secret-internal-key}") String internalSecret
    ) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(90));

        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .defaultHeader("x-internal-secret", internalSecret)
                .defaultHeader("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                .build();

        log.info("Initialized RevisionRoadmapsClient pointing to {}", baseUrl);
    }

    public ResponseEntity<String> generateRevisionRoadmap(RevisionRoadmapPayloadDTO payload) {
        return execute(() -> restClient.post()
                .uri("/api/roadmaps/milestone-failed")
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .toEntity(String.class), "generateRevisionRoadmap");
    }
    
    public ResponseEntity<String> getMyRevisionRoadmaps(
            String userId,
            String skillSlug,
            String skillId,
            Boolean includeArchived
    ) {
        return execute(() -> restClient.get()
                .uri(uriBuilder -> {
                    uriBuilder.path("/api/roadmaps/adaptations/me")
                            .queryParam("userId", userId);
                    if (skillSlug != null && !skillSlug.isBlank()) {
                        uriBuilder.queryParam("skillSlug", skillSlug.trim());
                    }
                    if (skillId != null && !skillId.isBlank()) {
                        uriBuilder.queryParam("skillId", skillId.trim());
                    }
                    if (Boolean.TRUE.equals(includeArchived)) {
                        uriBuilder.queryParam("includeArchived", "true");
                    }
                    return uriBuilder.build();
                })
                .accept(MediaType.APPLICATION_JSON)
                .retrieve()
                .toEntity(String.class), "getMyRevisionRoadmaps");
    }

    public ResponseEntity<String> updateChecklistItem(
            String adaptationId,
            String userId,
            UpdateRevisionChecklistRequest request
    ) {
        Map<String, Object> body = new HashMap<>();
        body.put("userId", userId);
        body.put("itemId", request.getItemId());
        body.put("completed", request.getCompleted());

        return execute(() -> restClient.patch()
                .uri("/api/roadmaps/adaptations/{adaptationId}/checklist", adaptationId)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .toEntity(String.class), "updateChecklistItem");
    }

    private ResponseEntity<String> execute(Supplier<ResponseEntity<String>> call, String operation) {
        try {
            ResponseEntity<String> upstream = call.get();
            // Strip upstream CORS/hop-by-hop headers so Gateway's Spring Security CORS headers stay intact.
            return ResponseEntity.status(upstream.getStatusCode())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(upstream.getBody());
        } catch (RestClientResponseException ex) {
            log.error("Node.js {} error: status={}, body={}", operation, ex.getStatusCode(), ex.getResponseBodyAsString());
            return ResponseEntity.status(ex.getStatusCode())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(ex.getResponseBodyAsString());
        } catch (ResourceAccessException ex) {
            log.error("Node.js {} unreachable or timed out: {}", operation, ex.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"success\":false,\"message\":\"Roadmap service is currently unavailable\"}");
        }
    }
}
