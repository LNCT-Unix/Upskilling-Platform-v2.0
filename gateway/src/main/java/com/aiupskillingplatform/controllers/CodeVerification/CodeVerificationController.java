package com.aiupskillingplatform.controllers.CodeVerification;

import com.aiupskillingplatform.dto.codeverification.CodeVerificationRequestDTO;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping("/api/code-verification")
public class CodeVerificationController {

    @PostMapping("/verify")
    public ResponseEntity<Map<String, String>> verifyCodingQuestion(
            @Valid @RequestBody CodeVerificationRequestDTO request,
            Authentication authentication
    ) {
        validateAuthenticated(authentication);
        // TODO: Delegate to CodeVerificationService once implemented
        return ResponseEntity.status(HttpStatus.NOT_IMPLEMENTED)
                .body(Map.of("message", "Code verification service is not implemented yet"));
    }

    private void validateAuthenticated(Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
    }
}
