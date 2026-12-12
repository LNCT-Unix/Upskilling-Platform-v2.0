package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubRepositoryRequestDTO;
import com.aiupskillingplatform.dto.github.GitHubRepositoryResponseDTO;
import com.aiupskillingplatform.entities.GitHubAccount;
import com.aiupskillingplatform.entities.GitHubRepository;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.GitHubAccountRepository;
import com.aiupskillingplatform.repositories.GitHubRepositoryRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.time.Instant;
import java.util.Locale;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class GitHubRepositoryService {

    private static final Pattern OWNER_PATTERN =
            Pattern.compile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$");

    private static final Pattern REPO_NAME_PATTERN =
            Pattern.compile("^[A-Za-z0-9._-]{1,100}$");

    private final GitHubRepositoryRepository gitHubRepositoryRepository;
    private final GitHubAccountRepository gitHubAccountRepository;
    private final UserRepository userRepository;

    @Transactional
    public GitHubRepositoryResponseDTO createRepository(
            GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        GitHubAccount githubAccount = getConnectedGitHubAccount(authentication);

        if (gitHubRepositoryRepository.existsByGithubAccountId(githubAccount.getId())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "A GitHub repository is already saved for this account. Use PUT /api/github/repository to update it."
            );
        }

        ParsedGitHubUrl parsed = parseAndValidateUrl(request.repoUrl());

        GitHubRepository repository = new GitHubRepository();
        repository.setGithubAccount(githubAccount);
        repository.setRepoUrl(parsed.canonicalUrl());
        repository.setOwner(parsed.owner());
        repository.setRepoName(parsed.repoName());

        GitHubRepository saved = gitHubRepositoryRepository.save(repository);
        return toResponseDTO(saved);
    }

    @Transactional(readOnly = true)
    public GitHubRepositoryResponseDTO getRepository(Authentication authentication) {
        GitHubAccount githubAccount = getConnectedGitHubAccount(authentication);

        GitHubRepository repository = gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "No GitHub repository found for this account."
                ));

        return toResponseDTO(repository);
    }

    @Transactional
    public GitHubRepositoryResponseDTO updateRepository(
            GitHubRepositoryRequestDTO request,
            Authentication authentication
    ) {
        GitHubAccount githubAccount = getConnectedGitHubAccount(authentication);

        GitHubRepository repository = gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "No GitHub repository found to update. Use POST /api/github/repository to add one first."
                ));

        ParsedGitHubUrl parsed = parseAndValidateUrl(request.repoUrl());

        repository.setRepoUrl(parsed.canonicalUrl());
        repository.setOwner(parsed.owner());
        repository.setRepoName(parsed.repoName());
        repository.setUpdatedAt(Instant.now());

        GitHubRepository updated = gitHubRepositoryRepository.save(repository);
        return toResponseDTO(updated);
    }

    @Transactional
    public void deleteRepository(Authentication authentication) {
        GitHubAccount githubAccount = getConnectedGitHubAccount(authentication);

        GitHubRepository repository = gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "No GitHub repository found to delete."
                ));

        gitHubRepositoryRepository.delete(repository);
    }

    private GitHubAccount getConnectedGitHubAccount(Authentication authentication) {
        User user = getAuthenticatedUser(authentication);
        return gitHubAccountRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "GitHub account is not connected. Please connect your GitHub account first."
                ));
    }

    private User getAuthenticatedUser(Authentication authentication) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User must be authenticated");
        }

        return userRepository.findByEmail(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated user not found"));
    }

    private ParsedGitHubUrl parseAndValidateUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Repository URL is required");
        }

        String trimmed = rawUrl.trim();
        URI uri;
        try {
            uri = URI.create(trimmed);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid GitHub repository URL. Expected format: https://github.com/owner/repository-name"
            );
        }

        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || !"https".equalsIgnoreCase(scheme)
                || host == null || (!"github.com".equalsIgnoreCase(host) && !"www.github.com".equalsIgnoreCase(host))
                || uri.getPort() != -1
                || uri.getRawUserInfo() != null
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid GitHub repository URL. Expected format: https://github.com/owner/repository-name"
            );
        }

        String path = uri.getPath();
        if (path == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid GitHub repository URL. Expected format: https://github.com/owner/repository-name"
            );
        }

        if (path.startsWith("/")) {
            path = path.substring(1);
        }
        if (path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }

        String[] segments = path.split("/");
        if (segments.length != 2) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "GitHub URL must point directly to a repository: https://github.com/owner/repository-name"
            );
        }

        String owner = segments[0];
        String repoName = segments[1];
        if (repoName.toLowerCase(Locale.ROOT).endsWith(".git")) {
            repoName = repoName.substring(0, repoName.length() - 4);
        }

        if (!OWNER_PATTERN.matcher(owner).matches()
                || ".".equals(repoName)
                || "..".equals(repoName)
                || !REPO_NAME_PATTERN.matcher(repoName).matches()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid GitHub repository owner or repository name"
            );
        }

        String canonicalUrl = "https://github.com/" + owner + "/" + repoName;
        return new ParsedGitHubUrl(canonicalUrl, owner, repoName);
    }

    private GitHubRepositoryResponseDTO toResponseDTO(GitHubRepository repository) {
        return new GitHubRepositoryResponseDTO(
                repository.getId(),
                repository.getGithubAccount().getId(),
                repository.getGithubAccount().getUsername(),
                repository.getRepoUrl(),
                repository.getOwner(),
                repository.getRepoName(),
                repository.getCreatedAt(),
                repository.getUpdatedAt()
        );
    }

    private record ParsedGitHubUrl(String canonicalUrl, String owner, String repoName) {}
}
