package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;

public record TopicDTO(
        String id,
        String name,
        List<String> points
) implements Serializable {}
