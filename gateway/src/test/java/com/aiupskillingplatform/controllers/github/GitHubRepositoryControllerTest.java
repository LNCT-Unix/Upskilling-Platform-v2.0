package com.aiupskillingplatform.controllers.github;

import com.aiupskillingplatform.dto.github.GitHubRepositoryRequestDTO;
import com.aiupskillingplatform.dto.github.GitHubRepositoryResponseDTO;
import com.aiupskillingplatform.services.github.GitHubRepositoryService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
class GitHubRepositoryControllerTest {

    private MockMvc mockMvc;

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();

    @Mock
    private GitHubRepositoryService gitHubRepositoryService;

    @InjectMocks
    private GitHubRepositoryController controller;

    private Authentication authentication;
    private GitHubRepositoryResponseDTO responseDTO;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(new MappingJackson2HttpMessageConverter(objectMapper))
                .build();

        authentication = new UsernamePasswordAuthenticationToken("dev@example.com", null, List.of());
        responseDTO = new GitHubRepositoryResponseDTO(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "devuser",
                "https://github.com/devuser/my-repo",
                "devuser",
                "my-repo",
                Instant.now(),
                Instant.now()
        );
    }

    @Test
    void createRepository_Returns201() throws Exception {
        when(gitHubRepositoryService.createRepository(any(), any())).thenReturn(responseDTO);

        mockMvc.perform(post("/api/github/repository")
                        .principal(authentication)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new GitHubRepositoryRequestDTO("https://github.com/devuser/my-repo")
                        )))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.repoUrl").value("https://github.com/devuser/my-repo"))
                .andExpect(jsonPath("$.owner").value("devuser"))
                .andExpect(jsonPath("$.repoName").value("my-repo"));
    }

    @Test
    void createRepository_BlankUrlReturns400() throws Exception {
        mockMvc.perform(post("/api/github/repository")
                        .principal(authentication)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repoUrl\": \"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void getRepository_Returns200() throws Exception {
        when(gitHubRepositoryService.getRepository(any())).thenReturn(responseDTO);

        mockMvc.perform(get("/api/github/repository").principal(authentication))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repoUrl").value("https://github.com/devuser/my-repo"));
    }

    @Test
    void getRepository_NotFoundReturns404() throws Exception {
        when(gitHubRepositoryService.getRepository(any()))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "No GitHub repository found for this account."));

        mockMvc.perform(get("/api/github/repository").principal(authentication))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("No GitHub repository found for this account."));
    }

    @Test
    void updateRepository_Returns200() throws Exception {
        when(gitHubRepositoryService.updateRepository(any(), any())).thenReturn(responseDTO);

        mockMvc.perform(put("/api/github/repository")
                        .principal(authentication)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new GitHubRepositoryRequestDTO("https://github.com/devuser/my-repo")
                        )))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repoName").value("my-repo"));
    }

    @Test
    void deleteRepository_Returns200() throws Exception {
        doNothing().when(gitHubRepositoryService).deleteRepository(any());

        mockMvc.perform(delete("/api/github/repository").principal(authentication))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("GitHub repository deleted successfully"));
    }
}
