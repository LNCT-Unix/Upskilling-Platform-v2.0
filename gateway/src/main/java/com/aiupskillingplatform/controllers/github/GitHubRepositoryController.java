package com.aiupskillingplatform.controllers.github;

import com.aiupskillingplatform.dto.dag.ApiErrorResponse;
import com.aiupskillingplatform.dto.github.GitHubRepositoryRequestDTO;
import com.aiupskillingplatform.dto.github.GitHubRepositoryResponseDTO;
import com.aiupskillingplatform.services.github.GitHubRepositoryService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.Authentication;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/github/repository")
@RequiredArgsConstructor
public class GitHubRepositoryController {

    private final GitHubRepositoryService gitHubRepositoryService;

    @PostMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> createRepository(
            @Valid @RequestBody GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        GitHubRepositoryResponseDTO response = gitHubRepositoryService.createRepository(request, authentication);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> getRepository(
            @RequestParam String track,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubRepositoryService.getRepository(track, authentication));
    }

    @GetMapping("/all")
    public ResponseEntity<List<GitHubRepositoryResponseDTO>> getAllRepositories(Authentication authentication) {
        return ResponseEntity.ok(gitHubRepositoryService.getAllRepositories(authentication));
    }

    @PutMapping
    public ResponseEntity<GitHubRepositoryResponseDTO> updateRepository(
            @Valid @RequestBody GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        return ResponseEntity.ok(gitHubRepositoryService.updateRepository(request, authentication));
    }

    @DeleteMapping
    public ResponseEntity<Map<String, String>> deleteRepository(
            @RequestParam String track,
            Authentication authentication
    ) {
        gitHubRepositoryService.deleteRepository(track, authentication);
        return ResponseEntity.ok(Map.of("message", "GitHub repository deleted successfully"));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiErrorResponse> handleResponseStatus(
            ResponseStatusException ex,
            HttpServletRequest request
    ) {
        HttpStatus status = HttpStatus.valueOf(ex.getStatusCode().value());
        String message = ex.getReason() != null ? ex.getReason() : status.getReasonPhrase();
        return ResponseEntity.status(status)
                .body(ApiErrorResponse.of(status.value(), status.getReasonPhrase(), message, request.getRequestURI()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(
            MethodArgumentNotValidException ex,
            HttpServletRequest request
    ) {
        Map<String, String> fieldErrors = new HashMap<>();
        String firstMessage = "Invalid request body";
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.put(fieldError.getField(), fieldError.getDefaultMessage());
            if ("Invalid request body".equals(firstMessage) && fieldError.getDefaultMessage() != null) {
                firstMessage = fieldError.getDefaultMessage();
            }
        }
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiErrorResponse.of(
                        HttpStatus.BAD_REQUEST.value(),
                        HttpStatus.BAD_REQUEST.getReasonPhrase(),
                        firstMessage,
                        request.getRequestURI(),
                        fieldErrors
                ));
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiErrorResponse> handleMissingParam(
            MissingServletRequestParameterException ex,
            HttpServletRequest request
    ) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiErrorResponse.of(
                        HttpStatus.BAD_REQUEST.value(),
                        HttpStatus.BAD_REQUEST.getReasonPhrase(),
                        ex.getMessage(),
                        request.getRequestURI()
                ));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleUnreadable(
            HttpMessageNotReadableException ex,
            HttpServletRequest request
    ) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiErrorResponse.of(
                        HttpStatus.BAD_REQUEST.value(),
                        HttpStatus.BAD_REQUEST.getReasonPhrase(),
                        "Invalid request payload",
                        request.getRequestURI()
                ));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConflict(
            DataIntegrityViolationException ex,
            HttpServletRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(ApiErrorResponse.of(
                        HttpStatus.CONFLICT.value(),
                        HttpStatus.CONFLICT.getReasonPhrase(),
                        "A GitHub repository is already configured for this track.",
                        request.getRequestURI()
                ));
    }
}
