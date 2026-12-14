package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.GitHubRepository;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GitHubRepositoryRepository extends JpaRepository<GitHubRepository, UUID> {

    Optional<GitHubRepository> findByUserIdAndTrackId(UUID userId, UUID trackId);

    boolean existsByUserIdAndTrackId(UUID userId, UUID trackId);

    List<GitHubRepository> findAllByUserIdOrderByCreatedAtDesc(UUID userId);
}
