package com.aiupskillingplatform.dto.revisionroadmaps;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WrongQuestionDTO {
    private String questionText;
    private String explanation;
    private String difficulty;
    private String topicName;
}
