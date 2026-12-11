package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.dto.roadmap.TopicQuestionResponseDTO;
import com.aiupskillingplatform.entities.CodingQuestion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CodingQuestionRepository extends JpaRepository<CodingQuestion, UUID> {

    Optional<CodingQuestion> findByIdAndActiveTrue(UUID id);

    List<CodingQuestion> findByActiveTrueOrderByQuestionNumberAsc();

    @Query("SELECT DISTINCT q FROM CodingQuestion q JOIN q.topics t WHERE t.id = :topicId AND q.active = true ORDER BY q.questionNumber ASC")
    List<CodingQuestion> findByTopicId(@Param("topicId") String topicId);

    @Query("SELECT DISTINCT q FROM CodingQuestion q JOIN q.topics t WHERE t.id IN :topicIds AND q.active = true ORDER BY q.questionNumber ASC")
    List<CodingQuestion> findByTopicIdIn(@Param("topicIds") List<String> topicIds);

    @Query("SELECT DISTINCT q FROM CodingQuestion q JOIN q.topics t WHERE t.step.id = :stepId AND q.active = true ORDER BY q.questionNumber ASC")
    List<CodingQuestion> findByStepId(@Param("stepId") Integer stepId);

    @Query("SELECT COUNT(DISTINCT q) FROM CodingQuestion q JOIN q.topics t WHERE t.id = :topicId AND q.active = true")
    long countByTopicId(@Param("topicId") String topicId);

    @Query("SELECT new com.aiupskillingplatform.dto.roadmap.TopicQuestionResponseDTO(t.id, t.name, q.id, q.questionNumber, q.questionText) " +
           "FROM CodingQuestion q JOIN q.topics t " +
           "WHERE t.id IN :topicIds AND q.active = true " +
           "ORDER BY t.order ASC, q.questionNumber ASC")
    List<TopicQuestionResponseDTO> findTopicQuestionsByTopicIdIn(@Param("topicIds") List<String> topicIds);
}
