package com.aiupskillingplatform.dto.dag;

import java.io.Serializable;
import java.util.UUID;

public record SkillGraphEdgeDTO(
        UUID prerequisiteSkillId,
        UUID dependentSkillId
) implements Serializable {}
