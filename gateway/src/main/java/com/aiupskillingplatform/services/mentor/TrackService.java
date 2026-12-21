package com.aiupskillingplatform.services.mentor;

import com.aiupskillingplatform.dto.mentor.CreateTrackRequest;
import com.aiupskillingplatform.dto.mentor.TrackResponse;
import com.aiupskillingplatform.entities.Track;
import com.aiupskillingplatform.repositories.TrackRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class TrackService {

    private final TrackRepository trackRepository;

    public TrackResponse createTrack(CreateTrackRequest request) {
        String normalizedSlug = request.slug().trim().toLowerCase();

        if (trackRepository.existsBySlug(normalizedSlug)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Track with slug '" + normalizedSlug + "' already exists"
            );
        }

        Track track = new Track();
        track.setName(request.name().trim());
        track.setSlug(normalizedSlug);
        track.setDescription(request.description());
        track.setActive(request.active() == null || request.active());

        Track saved = trackRepository.save(track);

        return new TrackResponse(
                saved.getId(),
                saved.getName(),
                saved.getSlug(),
                saved.getDescription(),
                saved.isActive()
        );
    }
}