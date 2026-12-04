package com.aiupskillingplatform.dto.revisionroadmaps;

import java.util.List;

/**
 * Payload sent to roadmap-service POST /api/roadmaps/milestone-failed.
 */
public record RevisionRoadmapPayloadDTO(
        String userId,
        String skillId,
        String skillSlug,
        String skillName,
        String attemptId,
        String requestId,
        Integer score,
        Integer totalQuestions,
        List<WrongQuestionDTO> wrongQuestions
) {}
