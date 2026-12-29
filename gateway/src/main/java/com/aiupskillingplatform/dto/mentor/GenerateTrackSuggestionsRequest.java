package com.aiupskillingplatform.dto.mentor;

public record GenerateTrackSuggestionsRequest(
        String prompt,
        String targetLevel,
        Integer skillCount
) {}
