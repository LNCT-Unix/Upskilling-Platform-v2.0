package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.GitHubRepository;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface GitHubRepositoryRepository extends JpaRepository<GitHubRepository, UUID> {

    Optional<GitHubRepository> findByGithubAccountId(UUID githubAccountId);

    boolean existsByGithubAccountId(UUID githubAccountId);
}
