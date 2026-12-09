package com.aiupskillingplatform.dto.roadmap;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record UserProgressResponseDTO(
        List<String> completed,
        Map<UUID, String> skillStatuses
) {
    public UserProgressResponseDTO(List<String> completed) {
        this(completed, Collections.emptyMap());
    }
}
