package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.GitHubAccount;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface GitHubAccountRepository extends JpaRepository<GitHubAccount, UUID> {

    Optional<GitHubAccount> findByUserId(UUID userId);

    Optional<GitHubAccount> findByGithubUserId(String githubUserId);

    boolean existsByUserId(UUID userId);
}
