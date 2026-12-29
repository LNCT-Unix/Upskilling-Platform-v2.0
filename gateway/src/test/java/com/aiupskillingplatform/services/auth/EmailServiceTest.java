package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.enums.OtpPurpose;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.web.server.ResponseStatusException;

import java.util.Properties;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EmailServiceTest {

    @Mock
    private JavaMailSender mailSender;

    private EmailService emailService;
    private MimeMessage mimeMessage;

    @BeforeEach
    void setUp() {
        emailService = new EmailService(mailSender, "no-reply@upskillingplatform.local");
        mimeMessage = new MimeMessage(Session.getInstance(new Properties()));
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);
    }

    @Test
    void sendOtpEmail_success_sendsHtmlEmailWithPurposeOtpAndExpiration() throws Exception {
        emailService.sendOtpEmail("user@example.com", OtpPurpose.EMAIL_VERIFICATION, "123456", 10);

        verify(mailSender).send(mimeMessage);
        assertEquals("Verify your email address", mimeMessage.getSubject());
        String content = (String) mimeMessage.getContent();
        assertTrue(content.contains("Email Verification"));
        assertTrue(content.contains("123456"));
        assertTrue(content.contains("10 minutes"));
    }

    @Test
    void sendOtpEmail_smtpFailure_throws503AndDoesNotReportSuccess() {
        doThrow(new MailSendException("Connection refused"))
                .when(mailSender).send(mimeMessage);

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> emailService.sendOtpEmail("user@example.com", OtpPurpose.PASSWORD_RESET, "654321", 10)
        );
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatusCode());
    }
}
