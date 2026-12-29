package com.aiupskillingplatform.repositories;

import com.aiupskillingplatform.entities.OtpVerification;
import com.aiupskillingplatform.enums.OtpPurpose;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface OtpVerificationRepository extends JpaRepository<OtpVerification, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            SELECT o FROM OtpVerification o
            WHERE o.email = :email
              AND o.purpose = :purpose
              AND o.consumedAt IS NULL
              AND o.invalidatedAt IS NULL
            """)
    Optional<OtpVerification> findActiveForUpdate(
            @Param("email") String email,
            @Param("purpose") OtpPurpose purpose
    );

    @Modifying
    @Query("""
            UPDATE OtpVerification o
            SET o.consumedAt = :now
            WHERE o.id = :id
              AND o.consumedAt IS NULL
              AND o.invalidatedAt IS NULL
            """)
    int consumeIfActive(@Param("id") UUID id, @Param("now") Instant now);

    Optional<OtpVerification> findTopByEmailAndPurposeOrderByCreatedAtDesc(
            String email,
            OtpPurpose purpose
    );
}
