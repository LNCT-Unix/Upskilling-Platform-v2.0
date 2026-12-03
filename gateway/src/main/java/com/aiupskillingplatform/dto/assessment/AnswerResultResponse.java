package com.aiupskillingplatform.dto.assessment;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

// Result of answer evaluation including explanation and next step
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AnswerResultResponse {
    private boolean correct;
    private String correctAnswer;
    private String explanation;
    private AssessmentStepResponse next;
}

