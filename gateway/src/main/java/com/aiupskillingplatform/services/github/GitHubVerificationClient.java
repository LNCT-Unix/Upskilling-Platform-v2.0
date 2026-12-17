package com.aiupskillingplatform.services.github;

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
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * HTTP client for the Node.js github-verification-service endpoints.
 */
@Slf4j
@Component
public class GitHubVerificationClient {

    private final RestClient restClient;

    public GitHubVerificationClient(
            @Value("${github.verification.service.base-url:http://localhost:3002}") String baseUrl,
            @Value("${github.verification.service.internal-secret:${INTERNAL_API_KEY:my-super-secret-internal-key}}") String internalSecret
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

        log.info("Initialized GitHubVerificationClient pointing to {}", baseUrl);
    }

    public ResponseEntity<String> startVerification(String userId, String repoUrl, String topicOrMilestone) {
        Map<String, Object> body = new HashMap<>();
        body.put("userId", userId);
        body.put("repoUrl", repoUrl);
        if (topicOrMilestone != null && !topicOrMilestone.isBlank()) {
            body.put("topicOrMilestone", topicOrMilestone.trim());
        }

        return execute(() -> restClient.post()
                .uri("/api/verify/start")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .toEntity(String.class), "startVerification");
    }

    public ResponseEntity<String> submitAnswers(String sessionId, String userId, List<String> userAnswers) {
        Map<String, Object> body = new HashMap<>();
        body.put("userId", userId);
        body.put("userAnswers", userAnswers);

        return execute(() -> restClient.post()
                .uri("/api/verify/{sessionId}/submit", sessionId)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .toEntity(String.class), "submitAnswers");
    }

    private ResponseEntity<String> execute(Supplier<ResponseEntity<String>> call, String operation) {
        try {
            ResponseEntity<String> upstream = call.get();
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
                    .body("{\"success\":false,\"message\":\"GitHub verification service is currently unavailable\"}");
        }
    }
}
