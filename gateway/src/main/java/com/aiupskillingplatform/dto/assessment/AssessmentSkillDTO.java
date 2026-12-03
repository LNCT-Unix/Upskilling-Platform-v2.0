package com.aiupskillingplatform.dto.assessment;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AssessmentSkillDTO {
    private UUID id;
    private String name;
    private String slug;
    private String categoryName;
    private UUID categoryId;
    private String status;
}

