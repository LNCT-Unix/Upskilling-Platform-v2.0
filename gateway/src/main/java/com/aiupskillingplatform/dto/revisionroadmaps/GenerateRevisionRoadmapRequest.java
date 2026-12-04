package com.aiupskillingplatform.dto.revisionroadmaps;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GenerateRevisionRoadmapRequest {
    private String attemptId;
    private String skillId;
    private String skillSlug;
    private String requestId;
}
