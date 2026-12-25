package com.aiupskillingplatform.services.majorproject;

import com.aiupskillingplatform.dto.majorproject.MajorProjectQuestionResponseDTO;
import com.aiupskillingplatform.entities.MajorProjectQuestion;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.MajorProjectQuestionRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MajorProjectQuestionServiceTest {

    @Mock
    private MajorProjectQuestionRepository majorProjectQuestionRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private MajorProjectQuestionService service;

    @Test
    @DisplayName("getRandomQuestion returns one active question for the track with all fields mapped")
    void getRandomQuestion_Success() {
        UUID trackId = UUID.randomUUID();
        Track track = new Track();
        track.setId(trackId);

        MajorProjectQuestion q1 = createQuestion(
                UUID.fromString("90000000-0000-0000-0000-000000000001"),
                track,
                1,
                "Library Management System",
                "Build a library backend.",
                List.of("Java OOP", "3NF Database")
        );
        MajorProjectQuestion q2 = createQuestion(
                UUID.fromString("90000000-0000-0000-0000-000000000002"),
                track,
                2,
                "E-Commerce Order & Inventory Backend",
                "Build an e-commerce backend.",
                List.of("ACID Transactions", "REST API & Security")
        );

        Authentication auth = authenticatedUser("learner@example.com");
        User user = new User();
        user.setEmail("learner@example.com");

        when(userRepository.findByEmail("learner@example.com")).thenReturn(Optional.of(user));
        when(majorProjectQuestionRepository.findByTrackIdAndActiveTrue(trackId)).thenReturn(List.of(q1, q2));

        MajorProjectQuestionResponseDTO result = service.getRandomQuestion(trackId, auth);

        assertNotNull(result);
        assertEquals(trackId, result.trackId());
        assertTrue(Set.of(q1.getId(), q2.getId()).contains(result.id()));
        if (result.id().equals(q1.getId())) {
            assertEquals(1, result.questionNumber());
            assertEquals("Library Management System", result.title());
            assertEquals("Build a library backend.", result.questionText());
            assertEquals(List.of("Java OOP", "3NF Database"), result.requirements());
        } else {
            assertEquals(2, result.questionNumber());
            assertEquals("E-Commerce Order & Inventory Backend", result.title());
            assertEquals("Build an e-commerce backend.", result.questionText());
            assertEquals(List.of("ACID Transactions", "REST API & Security"), result.requirements());
        }
        verify(majorProjectQuestionRepository).findByTrackIdAndActiveTrue(trackId);
    }

    @Test
    @DisplayName("getRandomQuestion throws 404 when track has no active questions")
    void getRandomQuestion_NoActiveQuestions_ThrowsNotFound() {
        UUID trackId = UUID.randomUUID();
        Authentication auth = authenticatedUser("learner@example.com");
        User user = new User();
        user.setEmail("learner@example.com");

        when(userRepository.findByEmail("learner@example.com")).thenReturn(Optional.of(user));
        when(majorProjectQuestionRepository.findByTrackIdAndActiveTrue(trackId)).thenReturn(List.of());

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.getRandomQuestion(trackId, auth)
        );

        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
        assertTrue(ex.getReason().contains(trackId.toString()));
    }

    @Test
    @DisplayName("getRandomQuestion throws 401 when authentication is null or anonymous")
    void getRandomQuestion_Unauthenticated_ThrowsUnauthorized() {
        UUID trackId = UUID.randomUUID();

        ResponseStatusException nullAuthEx = assertThrows(
                ResponseStatusException.class,
                () -> service.getRandomQuestion(trackId, null)
        );
        assertEquals(HttpStatus.UNAUTHORIZED, nullAuthEx.getStatusCode());

        Authentication anonymous = new AnonymousAuthenticationToken(
                "key",
                "anonymousUser",
                List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))
        );
        ResponseStatusException anonEx = assertThrows(
                ResponseStatusException.class,
                () -> service.getRandomQuestion(trackId, anonymous)
        );
        assertEquals(HttpStatus.UNAUTHORIZED, anonEx.getStatusCode());
    }

    @Test
    @DisplayName("getRandomQuestion throws 401 when authenticated email does not exist")
    void getRandomQuestion_UserNotFound_ThrowsUnauthorized() {
        UUID trackId = UUID.randomUUID();
        Authentication auth = authenticatedUser("missing@example.com");

        when(userRepository.findByEmail("missing@example.com")).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.getRandomQuestion(trackId, auth)
        );
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatusCode());
    }

    private Authentication authenticatedUser(String email) {
        return new UsernamePasswordAuthenticationToken(
                email,
                null,
                List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );
    }

    private MajorProjectQuestion createQuestion(
            UUID id,
            Track track,
            int number,
            String title,
            String text,
            List<String> requirements
    ) {
        MajorProjectQuestion question = new MajorProjectQuestion();
        question.setId(id);
        question.setTrack(track);
        question.setQuestionNumber(number);
        question.setTitle(title);
        question.setQuestionText(text);
        question.setRequirements(requirements);
        question.setActive(true);
        return question;
    }
}
