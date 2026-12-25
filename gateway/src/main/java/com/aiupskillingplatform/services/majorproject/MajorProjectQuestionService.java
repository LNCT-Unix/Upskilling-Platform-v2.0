package com.aiupskillingplatform.services.majorproject;

import com.aiupskillingplatform.dto.majorproject.MajorProjectQuestionResponseDTO;
import com.aiupskillingplatform.entities.MajorProjectQuestion;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.MajorProjectQuestionRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class MajorProjectQuestionService {

    private final MajorProjectQuestionRepository majorProjectQuestionRepository;
    private final UserRepository userRepository;

    @Transactional(readOnly = true)
    public MajorProjectQuestionResponseDTO getRandomQuestion(UUID trackId, Authentication authentication) {
        getAuthenticatedUser(authentication);

        List<MajorProjectQuestion> activeQuestions =
                majorProjectQuestionRepository.findByTrackIdAndActiveTrue(trackId);

        if (activeQuestions.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.NOT_FOUND,
                    "No active major project questions found for track: " + trackId
            );
        }

        MajorProjectQuestion selected = activeQuestions.get(
                ThreadLocalRandom.current().nextInt(activeQuestions.size())
        );

        return toResponseDTO(selected);
    }

    private User getAuthenticatedUser(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }

        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));
    }

    private MajorProjectQuestionResponseDTO toResponseDTO(MajorProjectQuestion question) {
        List<String> requirements = question.getRequirements() != null
                ? List.copyOf(question.getRequirements())
                : List.of();

        return new MajorProjectQuestionResponseDTO(
                question.getId(),
                question.getTrack().getId(),
                question.getQuestionNumber(),
                question.getTitle(),
                question.getQuestionText(),
                requirements
        );
    }
}
