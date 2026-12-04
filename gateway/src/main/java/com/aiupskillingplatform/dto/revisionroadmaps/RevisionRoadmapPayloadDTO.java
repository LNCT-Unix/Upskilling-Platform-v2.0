package com.aiupskillingplatform.dto.revisionroadmaps;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * Payload sent to roadmap-service POST /api/roadmaps/milestone-failed.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RevisionRoadmapPayloadDTO {
    private String userId;
    private String skillId;
    private String skillSlug;
    private String skillName;
    private String attemptId;
    private String requestId;
    private Integer score;
    private Integer totalQuestions;
    private List<WrongQuestionDTO> wrongQuestions;
    private List<ExistingTopicDTO> existingTopics;
    private List<String> existingResourceUrls;
}
