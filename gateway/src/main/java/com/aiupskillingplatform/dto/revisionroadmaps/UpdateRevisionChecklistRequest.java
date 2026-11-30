package com.aiupskillingplatform.dto.revisionroadmaps;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateRevisionChecklistRequest {

    @NotBlank(message = "itemId is required")
    private String itemId;

    @NotNull(message = "completed must be a boolean")
    private Boolean completed;
}
