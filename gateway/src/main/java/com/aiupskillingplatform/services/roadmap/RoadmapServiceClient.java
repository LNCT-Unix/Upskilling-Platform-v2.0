
package com.aiupskillingplatform.services.roadmap;

import com.aiupskillingplatform.dto.revisionroadmaps.*;
import com.aiupskillingplatform.dto.roadmap.UpdateProgressRequestDTO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.*;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.function.Supplier;

@Service
public class RoadmapServiceClient {

    private final RestClient roadmapService;

    public RoadmapServiceClient(
            @Value("${roadmap.service.base-url:http://localhost:3000}") String baseUrl,
            @Value("${roadmap.service.internal-secret:my-super-secret-internal-key}") String secret) {

        var factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        factory.setReadTimeout(Duration.ofSeconds(90));

        roadmapService = RestClient.builder().baseUrl(baseUrl)
                .requestFactory(factory)
                .defaultHeader("x-internal-secret", secret)
                .build();
    }

    public ResponseEntity<String> getStructure(String track) {
        return send(() -> roadmapService.get()
                .uri("/api/roadmaps/page?track={track}", track)
                .retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> getProgress(String track, String userId) {
        return send(() -> roadmapService.get()
                .uri("/api/roadmaps/page/progress?track={track}", track)
                .header("x-user-id", userId)
                .retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> updateProgress(String track, String topicKey,
                                                 String userId, UpdateProgressRequestDTO request) {
        return send(() -> roadmapService.put()
                .uri("/api/roadmaps/page/progress/{topicKey}?track={track}", topicKey, track)
                .header("x-user-id", userId)
                .contentType(MediaType.APPLICATION_JSON)
                .body(request).retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> getResources(String track, String topicKey, String type) {
        return send(() -> roadmapService.get()
                .uri(uri -> {
                    uri.path("/api/roadmaps/page/topics/{topicKey}/resources");
                    if (track != null && !track.isBlank()) uri.queryParam("track", track);
                    if (type != null) uri.queryParam("type", type);
                    return uri.build(topicKey);
                })
                .retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> generateRevision(RevisionRoadmapPayloadDTO payload) {
        return send(() -> roadmapService.post()
                .uri("/api/roadmaps/milestone-failed")
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload).retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> getAdaptations(String userId, String skillSlug,
                                                 String skillId, Boolean includeArchived) {
        return send(() -> roadmapService.get()
                .uri(uri -> {
                    uri.path("/api/roadmaps/adaptations/me").queryParam("userId", userId);
                    if (skillSlug != null && !skillSlug.isBlank())
                        uri.queryParam("skillSlug", skillSlug.trim());
                    if (skillId != null && !skillId.isBlank())
                        uri.queryParam("skillId", skillId.trim());
                    if (Boolean.TRUE.equals(includeArchived))
                        uri.queryParam("includeArchived", true);
                    return uri.build();
                })
                .retrieve().toEntity(String.class));
    }

    public ResponseEntity<String> updateChecklist(String adaptationId, String userId,
                                                  UpdateRevisionChecklistRequest request) {
        return send(() -> roadmapService.patch()
                .uri("/api/roadmaps/adaptations/{id}/checklist", adaptationId)
                .header("x-user-id", userId)
                .contentType(MediaType.APPLICATION_JSON)
                .body(request).retrieve().toEntity(String.class));
    }

    private ResponseEntity<String> send(Supplier<ResponseEntity<String>> request) {
        try {
            return request.get();
        } catch (RestClientResponseException ex) {
            return ResponseEntity.status(ex.getStatusCode())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(ex.getResponseBodyAsString());
        } catch (ResourceAccessException ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body("{\"success\":false,\"message\":\"Roadmap service is currently unavailable\"}");
        }
    }
}
