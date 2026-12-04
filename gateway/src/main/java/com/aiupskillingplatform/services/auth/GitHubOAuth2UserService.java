
package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.enums.*;
import com.aiupskillingplatform.repositories.UserRepository;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.security.oauth2.client.userinfo.*;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.*;

@Service
public class GitHubOAuth2UserService extends DefaultOAuth2UserService {

    private final UserRepository userRepository;
    private final RestClient restClient = RestClient.create();

    public GitHubOAuth2UserService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public OAuth2User loadUser(OAuth2UserRequest request) {
        OAuth2User githubUser = super.loadUser(request);
        Map<String, Object> attributes = githubUser.getAttributes();

        String githubId = String.valueOf(attributes.get("id"));
        String username = (String) attributes.get("login");

        if (attributes.get("id") == null || username == null)
            throw new OAuth2AuthenticationException(new OAuth2Error("invalid_github_profile"),
                    "GitHub profile is missing required information.");

        String email = fetchVerifiedEmail(request);
        User user = userRepository.findByGithubId(githubId)
                .orElseGet(() -> createUser(githubId, username, email, attributes));

        if (user.getStatus() != UserStatus.ACTIVE)
            throw new OAuth2AuthenticationException(new OAuth2Error("account_not_active"),
                    "This account is not active.");

        return githubUser;
    }

    private String fetchVerifiedEmail(OAuth2UserRequest request) {
        List<Map<String, Object>> emails = restClient.get()
                .uri("https://api.github.com/user/emails")
                .headers(h -> h.setBearerAuth(request.getAccessToken().getTokenValue()))
                .retrieve().body(new ParameterizedTypeReference<>() {});

        if (emails != null)
            for (Map<String, Object> email : emails)
                if (Boolean.TRUE.equals(email.get("primary")) && Boolean.TRUE.equals(email.get("verified")))
                    return ((String) email.get("email")).toLowerCase();

        throw new OAuth2AuthenticationException(new OAuth2Error("verified_email_not_found"),
                "A primary verified GitHub email is required.");
    }

    private User createUser(String githubId, String username, String email, Map<String, Object> attributes) {
        if (userRepository.existsByEmail(email))
            throw new OAuth2AuthenticationException(new OAuth2Error("email_already_registered"),
                    "An account with this email already exists. Please log in using your existing account.");

        User user = new User();
        user.setGithubId(githubId);
        user.setEmail(email);
        user.setPasswordHash(null);
        user.setFullName(attributes.get("name") != null && !((String) attributes.get("name")).isBlank()
                ? (String) attributes.get("name") : username);

        if (!userRepository.existsByUsername(username)) user.setUsername(username);

        user.setProfilePictureUrl((String) attributes.get("avatar_url"));
        user.setEmailVerified(true);
        user.setRole(Role.USER);
        user.setStatus(UserStatus.ACTIVE);

        return userRepository.save(user);
    }
}
