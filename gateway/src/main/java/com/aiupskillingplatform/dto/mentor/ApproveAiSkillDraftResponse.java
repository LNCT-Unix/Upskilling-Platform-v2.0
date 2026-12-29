package com.aiupskillingplatform.dto.mentor;

import java.util.List;
import java.util.UUID;

public record ApproveAiSkillDraftResponse(
        UUID jobId,
        UUID trackId,
        int skillsCreated,
        int dependenciesCreated,
        List<SkillResponse> skills
) {}
