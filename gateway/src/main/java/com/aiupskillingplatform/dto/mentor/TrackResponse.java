package com.aiupskillingplatform.dto.mentor;

import java.util.UUID;

public record TrackResponse(
        UUID id,
        String name,
        String slug,
        String description,
        boolean active
) {}