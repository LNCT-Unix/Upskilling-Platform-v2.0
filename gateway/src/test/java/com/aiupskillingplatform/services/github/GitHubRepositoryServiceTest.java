package com.aiupskillingplatform.services.github;

import com.aiupskillingplatform.dto.github.GitHubRepositoryRequestDTO;
import com.aiupskillingplatform.dto.github.GitHubRepositoryResponseDTO;
import com.aiupskillingplatform.entities.GitHubAccount;
import com.aiupskillingplatform.entities.GitHubRepository;
import com.aiupskillingplatform.entities.User;
import com.aiupskillingplatform.repositories.GitHubAccountRepository;
import com.aiupskillingplatform.repositories.GitHubRepositoryRepository;
import com.aiupskillingplatform.repositories.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class GitHubRepositoryServiceTest {

    @Mock
    private GitHubRepositoryRepository gitHubRepositoryRepository;

    @Mock
    private GitHubAccountRepository gitHubAccountRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private GitHubRepositoryService service;

    private User user;
    private GitHubAccount githubAccount;
    private Authentication authentication;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("dev@example.com");
        user.setFullName("Dev User");

        githubAccount = new GitHubAccount();
        githubAccount.setId(UUID.randomUUID());
        githubAccount.setUser(user);
        githubAccount.setGithubUserId("12345");
        githubAccount.setUsername("devuser");
        githubAccount.setEncryptedAccessToken("encrypted-token");

        authentication = new UsernamePasswordAuthenticationToken("dev@example.com", null, List.of());
    }

    @Test
    void createRepository_Success() {
        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.existsByGithubAccountId(githubAccount.getId())).thenReturn(false);
        when(gitHubRepositoryRepository.save(any(GitHubRepository.class))).thenAnswer(invocation -> {
            GitHubRepository repo = invocation.getArgument(0);
            repo.setId(UUID.randomUUID());
            return repo;
        });

        GitHubRepositoryResponseDTO result = service.createRepository(
                new GitHubRepositoryRequestDTO("https://github.com/devuser/my-project.git"),
                authentication
        );

        assertNotNull(result.id());
        assertEquals(githubAccount.getId(), result.githubAccountId());
        assertEquals("devuser", result.githubUsername());
        assertEquals("https://github.com/devuser/my-project", result.repoUrl());
        assertEquals("devuser", result.owner());
        assertEquals("my-project", result.repoName());
    }

    @Test
    void createRepository_ThrowsWhenGitHubAccountNotConnected() {
        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.createRepository(new GitHubRepositoryRequestDTO("https://github.com/devuser/repo"), authentication)
        );

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        verify(gitHubRepositoryRepository, never()).save(any());
    }

    @Test
    void createRepository_ThrowsConflictWhenAlreadyExists() {
        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.existsByGithubAccountId(githubAccount.getId())).thenReturn(true);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.createRepository(new GitHubRepositoryRequestDTO("https://github.com/devuser/repo"), authentication)
        );

        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        verify(gitHubRepositoryRepository, never()).save(any());
    }

    @Test
    void createRepository_ThrowsBadRequestOnInvalidUrl() {
        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.existsByGithubAccountId(githubAccount.getId())).thenReturn(false);

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.createRepository(new GitHubRepositoryRequestDTO("https://gitlab.com/devuser/repo"), authentication)
        );

        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        verify(gitHubRepositoryRepository, never()).save(any());
    }

    @Test
    void getRepository_Success() {
        GitHubRepository repo = new GitHubRepository();
        repo.setId(UUID.randomUUID());
        repo.setGithubAccount(githubAccount);
        repo.setRepoUrl("https://github.com/devuser/my-project");
        repo.setOwner("devuser");
        repo.setRepoName("my-project");

        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())).thenReturn(Optional.of(repo));

        GitHubRepositoryResponseDTO result = service.getRepository(authentication);

        assertEquals(repo.getId(), result.id());
        assertEquals("https://github.com/devuser/my-project", result.repoUrl());
    }

    @Test
    void updateRepository_Success() {
        GitHubRepository repo = new GitHubRepository();
        repo.setId(UUID.randomUUID());
        repo.setGithubAccount(githubAccount);
        repo.setRepoUrl("https://github.com/devuser/old-repo");
        repo.setOwner("devuser");
        repo.setRepoName("old-repo");

        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())).thenReturn(Optional.of(repo));
        when(gitHubRepositoryRepository.save(any(GitHubRepository.class))).thenAnswer(i -> i.getArgument(0));

        GitHubRepositoryResponseDTO result = service.updateRepository(
                new GitHubRepositoryRequestDTO("https://github.com/devuser/new-repo"),
                authentication
        );

        assertEquals("https://github.com/devuser/new-repo", result.repoUrl());
        assertEquals("devuser", result.owner());
        assertEquals("new-repo", result.repoName());
    }

    @Test
    void deleteRepository_Success() {
        GitHubRepository repo = new GitHubRepository();
        repo.setId(UUID.randomUUID());
        repo.setGithubAccount(githubAccount);

        when(userRepository.findByEmail("dev@example.com")).thenReturn(Optional.of(user));
        when(gitHubAccountRepository.findByUserId(user.getId())).thenReturn(Optional.of(githubAccount));
        when(gitHubRepositoryRepository.findByGithubAccountId(githubAccount.getId())).thenReturn(Optional.of(repo));

        service.deleteRepository(authentication);

        verify(gitHubRepositoryRepository).delete(repo);
    }
}
