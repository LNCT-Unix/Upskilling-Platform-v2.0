package com.aiupskillingplatform.dto.roadmap;

import java.io.Serializable;
import java.util.List;

public record RoadmapStructureResponseDTO(
        List<CategoryDTO> categories
) implements Serializable {}
