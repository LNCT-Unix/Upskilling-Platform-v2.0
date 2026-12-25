package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.MajorProjectQuestion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MajorProjectQuestionRepository extends JpaRepository<MajorProjectQuestion, UUID> {

    List<MajorProjectQuestion> findByTrackIdAndActiveTrue(UUID trackId);
}
