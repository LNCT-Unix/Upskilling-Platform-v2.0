package com.aiupskillingplatform.dto.revisionroadmaps;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class ExistingTopicDTO {
    private String name;
    private List<String> points;
}
