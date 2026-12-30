package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubQuestionsGeneratedEvent;
import com.aiupskillingplatform.dto.github.GitHubVerificationCompletedEvent;
import com.aiupskillingplatform.entities.GitHubRepository;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.GitHubRepositoryRepository;
import com.aiupskillingplatform.repositories.TrackRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class GitHubVerificationStatusStoreAndRepoTest {

    @Test
    void markSubmissionQueued_rejectsTerminalSessionAndWrongUser() {
        GitHubVerificationStatusStore store = new GitHubVerificationStatusStore();
        UUID ownerId = UUID.randomUUID();
        String owner = ownerId.toString();
        store.markQuestionsGenerated(new GitHubQuestionsGeneratedEvent(
                "req-1", "sess-1", owner, null, "java",
                "octocat/demo", "main", "abc", "", "Java",
                "PENDING_QUIZ", 0, 3, 3, null, List.of(), null
        ), "java");

        ResponseStatusException forbidden = assertThrows(
                ResponseStatusException.class,
                () -> store.markSubmissionQueued("sess-1", UUID.randomUUID().toString())
        );
        assertEquals(HttpStatus.FORBIDDEN, forbidden.getStatusCode());

        // Mark session PASSED via Kafka event
        store.markFromKafkaEvent(new GitHubVerificationCompletedEvent(
                "evt-1", null, 1, null, null, null,
                "req-1", "sub-1", "sess-1", owner, null, "java",
                "octocat/demo", "main", "abc", "", "Java",
                "PASSED", true, 1, 3, 2, null,
                new GitHubVerificationCompletedEvent.Evaluation(true, 90.0, List.of("Great"))
        ), "java", "MASTERED");

        // Resubmitting to a PASSED session must be rejected without corrupting state
        ResponseStatusException alreadyDone = assertThrows(
                ResponseStatusException.class,
                () -> store.markSubmissionQueued("sess-1", owner)
        );
        assertEquals(HttpStatus.BAD_REQUEST, alreadyDone.getStatusCode());
        assertEquals("PASSED", store.getStatus("sess-1", ownerId).status());
    }

    @Test
    void markFromKafkaEvent_protectsPassedSessionAndOwnerFromMismatchedFailure() {
        GitHubVerificationStatusStore store = new GitHubVerificationStatusStore();
        UUID ownerId = UUID.randomUUID();
        String owner = ownerId.toString();

        store.markQuestionsGenerated(new GitHubQuestionsGeneratedEvent(
                "req-1", "sess-1", owner, null, "java",
                "octocat/demo", "main", "abc", "", "Java",
                "PASSED", 1, 3, 2, null, List.of(), null
        ), "java");

        // Mismatched user event must be ignored
        store.markFromKafkaEvent(new GitHubVerificationCompletedEvent(
                "evt-bad-user", null, 1, null, null, null,
                "req-1", "sub-2", "sess-1", UUID.randomUUID().toString(), null, "java",
                "octocat/demo", "main", "abc", "", "Java",
                "FAILED", false, 1, 3, 0, "Forbidden", null
        ), "java", null);

        // Same user late FAILED error must not overwrite PASSED
        store.markFromKafkaEvent(new GitHubVerificationCompletedEvent(
                "evt-late-fail", null, 1, null, null, null,
                "req-1", "sub-3", "sess-1", owner, null, "java",
                "octocat/demo", "main", "abc", "", "Java",
                "FAILED", false, 1, 3, 0, "Session is not awaiting answers", null
        ), "java", null);

        var status = store.getStatus("sess-1", ownerId);
        assertEquals("PASSED", status.status());
        assertTrue(status.success());
    }

    @Test
    void getRepository_lowercasesTrackSlug() {
        GitHubRepositoryRepository repoRepo = mock(GitHubRepositoryRepository.class);
        TrackRepository trackRepo = mock(TrackRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        GitHubRepositoryService service = new GitHubRepositoryService(repoRepo, trackRepo, userRepo);

        UUID userId = UUID.randomUUID();
        UUID trackId = UUID.randomUUID();

        User user = new User();
        user.setId(userId);
        user.setEmail("u@example.com");

        Track track = new Track();
        track.setId(trackId);
        track.setSlug("backend-development");
        track.setName("Backend Development");
        track.setActive(true);

        GitHubRepository saved = new GitHubRepository();
        saved.setId(UUID.randomUUID());
        saved.setUser(user);
        saved.setTrack(track);
        saved.setRepoUrl("https://github.com/octocat/demo");
        saved.setOwner("octocat");
        saved.setRepoName("demo");

        when(userRepo.findByEmail("u@example.com")).thenReturn(Optional.of(user));
        when(trackRepo.findBySlugAndActiveTrue("backend-development")).thenReturn(Optional.of(track));
        when(repoRepo.findByUserIdAndTrackId(userId, trackId)).thenReturn(Optional.of(saved));

        var dto = service.getRepository(
                "Backend-Development",
                new UsernamePasswordAuthenticationToken("u@example.com", null, List.of())
        );
        assertEquals("backend-development", dto.trackSlug());
        assertEquals("https://github.com/octocat/demo", dto.repoUrl());
    }
}
