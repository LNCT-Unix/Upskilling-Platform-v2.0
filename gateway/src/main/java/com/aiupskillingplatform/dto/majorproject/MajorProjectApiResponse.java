package com.aiupskillingplatform.dto.majorproject;

public record MajorProjectApiResponse<T>(
        boolean success,
        String message,
        T data
) {
    public static <T> MajorProjectApiResponse<T> ok(String message, T data) {
        return new MajorProjectApiResponse<>(true, message, data);
    }
}
