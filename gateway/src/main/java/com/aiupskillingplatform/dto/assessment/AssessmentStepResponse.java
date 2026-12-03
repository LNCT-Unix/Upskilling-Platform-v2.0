package com.aiupskillingplatform.dto.assessment;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

// Assessment progress step containing current question and skill details
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AssessmentStepResponse {
    private int questionIndex;
    private int questionNumber;
    private int totalQuestions;
    private boolean completed;
    private AssessmentSkillDTO skill;
    private AssessmentQuestionDTO question;
    private String message;
}

