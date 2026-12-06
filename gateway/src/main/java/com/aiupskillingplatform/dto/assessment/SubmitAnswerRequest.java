package com.aiupskillingplatform.dto.assessment;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Getter
@Setter 
public class SubmitAnswerRequest {
    @NotNull
    private UUID questionId;

    @NotBlank
    private String selectedAnswer;

    private String difficulty;
}

