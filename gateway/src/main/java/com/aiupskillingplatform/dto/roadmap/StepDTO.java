package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;
import java.util.UUID;

public record StepDTO(
        Integer id,
        String title,
        UUID skillId,
        String skillSlug,
        List<TopicDTO> topics
) implements Serializable {}
