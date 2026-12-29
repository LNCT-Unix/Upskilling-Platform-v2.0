package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;

public record TopicResourceResponseDTO(
        String title,
        String url
) implements Serializable {}
