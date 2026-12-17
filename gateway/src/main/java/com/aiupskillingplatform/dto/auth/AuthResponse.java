package com.aiupskillingplatform.dto.auth;

import com.fasterxml.jackson.annotation.JsonIgnore;

public record AuthResponse(
        @JsonIgnore String accessToken,
        @JsonIgnore String refreshToken,
        String tokenType,
        UserResponse user
) {}
