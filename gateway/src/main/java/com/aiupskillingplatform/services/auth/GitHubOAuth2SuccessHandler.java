
package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.repositories.UserRepository;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Instant;
import java.util.UUID;

@Component
public class GitHubOAuth2SuccessHandler implements AuthenticationSuccessHandler {

    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final String frontendRedirectUri;

    public GitHubOAuth2SuccessHandler(JwtService jwtService, UserRepository userRepository,
                                      @Value("${app.oauth2.redirect-uri:http://localhost:5173/oauth2/callback}") String frontendRedirectUri) {
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.frontendRedirectUri = frontendRedirectUri;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException {

        OAuth2User oauthUser = (OAuth2User) authentication.getPrincipal();
        Object githubIdValue = oauthUser.getAttribute("id");
        String githubId = String.valueOf(githubIdValue);

        var appUser = userRepository.findByGithubId(githubId)
                .orElseThrow(() -> new IllegalStateException("GitHub user not found."));

        UserDetails userDetails = User.withUsername(appUser.getEmail())
                .password("").roles(appUser.getRole().name()).build();

        String accessToken = jwtService.generateAccessToken(userDetails);
        String exchangeCode = UUID.randomUUID().toString();

        var session = request.getSession(true);
        session.setAttribute("GITHUB_OAUTH2_EXCHANGE_CODE", exchangeCode);
        session.setAttribute("GITHUB_OAUTH2_ACCESS_TOKEN", accessToken);
        session.setAttribute("GITHUB_OAUTH2_EXCHANGE_EXPIRY", Instant.now().plusSeconds(120).toEpochMilli());

        String separator = frontendRedirectUri.contains("?") ? "&" : "?";
        response.sendRedirect(frontendRedirectUri + separator + "code=" + exchangeCode);
    }
}
