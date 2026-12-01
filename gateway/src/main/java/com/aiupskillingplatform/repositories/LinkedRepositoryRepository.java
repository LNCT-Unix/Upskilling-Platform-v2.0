package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.LinkedRepository;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface LinkedRepositoryRepository extends JpaRepository<LinkedRepository, UUID> {

    List<LinkedRepository> findByUserIdAndActiveTrueOrderByCreatedAtDesc(UUID userId);

    Optional<LinkedRepository> findByUserIdAndRepositoryId(UUID userId, Long repositoryId);

    Optional<LinkedRepository> findByIdAndUserId(UUID id, UUID userId);
}
