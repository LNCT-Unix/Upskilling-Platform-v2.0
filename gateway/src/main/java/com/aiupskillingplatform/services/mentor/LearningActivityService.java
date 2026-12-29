package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.entities.StudentLearningActivity;
import com.aiupskillingplatform.repositories.StudentLearningActivityRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class LearningActivityService {

    public static final long MAX_ACTIVE_GAP_SECONDS = 10 * 60L;
    public static final long EVENT_CREDIT_CAP_SECONDS = 5 * 60L;

    private final StudentLearningActivityRepository activityRepository;

    @Transactional
    public void recordActivity(UUID userId, UUID trackId, UUID skillId, String activityType, String targetId) {
        if (userId == null || activityType == null || activityType.isBlank()) {
            return;
        }
        try {
            Instant now = Instant.now();
            long minuteBucket = now.truncatedTo(ChronoUnit.MINUTES).getEpochSecond();
            String safeTarget = (targetId != null && !targetId.isBlank()) ? targetId.trim() : "none";
            String dedupeKey = userId + ":" + activityType + ":" + safeTarget + ":" + minuteBucket;
            if (dedupeKey.length() > 160) {
                dedupeKey = dedupeKey.substring(0, 160);
            }
            activityRepository.insertIgnoreDuplicate(userId, trackId, skillId, activityType, dedupeKey, now);
        } catch (Exception ex) {
            log.warn("Failed to record learning activity {} for user {}: {}", activityType, userId, ex.getMessage());
        }
    }

    public long calculateEstimatedActiveLearningMinutes(List<StudentLearningActivity> events) {
        if (events == null || events.size() < 2) {
            return 0L;
        }

        long totalCreditedSeconds = 0L;
        Instant prev = events.get(0).getOccurredAt();

        for (int i = 1; i < events.size(); i++) {
            Instant curr = events.get(i).getOccurredAt();
            if (curr == null || prev == null) {
                prev = curr;
                continue;
            }
            long gapSeconds = Duration.between(prev, curr).getSeconds();
            if (gapSeconds > 0 && gapSeconds <= MAX_ACTIVE_GAP_SECONDS) {
                totalCreditedSeconds += Math.min(gapSeconds, EVENT_CREDIT_CAP_SECONDS);
            }
            prev = curr;
        }

        return Math.round(totalCreditedSeconds / 60.0);
    }
}
