package com.aiupskillingplatform.dto.assessment;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

// Question payload sent to user without correct answer or explanation
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AssessmentQuestionDTO {
    private UUID id;
    private String text;
    private String type;
    private Object options;
    private String difficulty;
}

