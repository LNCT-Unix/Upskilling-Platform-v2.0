package com.aiupskillingplatform.dto.mentor;

public record GenerateSkillAssessmentsRequest(
        String prompt,
        Integer questionCount
) {}
