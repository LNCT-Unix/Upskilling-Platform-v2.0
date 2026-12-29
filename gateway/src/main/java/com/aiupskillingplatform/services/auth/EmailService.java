package com.aiupskillingplatform.services.auth;

import com.aiupskillingplatform.enums.OtpPurpose;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;

@Slf4j
@Service
public class EmailService {

    private final JavaMailSender mailSender;
    private final String fromAddress;

    public EmailService(
            JavaMailSender mailSender,
            @Value("${app.mail.from:no-reply@upskillingplatform.local}") String fromAddress
    ) {
        if (fromAddress == null || fromAddress.isBlank()) {
            throw new IllegalArgumentException("app.mail.from must not be blank");
        }
        this.mailSender = mailSender;
        this.fromAddress = fromAddress.trim();
    }

    public void sendOtpEmail(String toEmail, OtpPurpose purpose, String otpCode, int expirationMinutes) {
        String subject = purpose == OtpPurpose.EMAIL_VERIFICATION
                ? "Verify your email address"
                : "Reset your password";

        String purposeLabel = purpose == OtpPurpose.EMAIL_VERIFICATION
                ? "Email Verification"
                : "Password Reset";

        String actionText = purpose == OtpPurpose.EMAIL_VERIFICATION
                ? "Use the one-time verification code below to verify your email address."
                : "Use the one-time verification code below to reset your password.";

        String html = buildOtpHtml(purposeLabel, actionText, otpCode, expirationMinutes);

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, StandardCharsets.UTF_8.name());
            helper.setFrom(fromAddress);
            helper.setTo(toEmail);
            helper.setSubject(subject);
            helper.setText(html, true);
            mailSender.send(message);
            log.info("Sent {} OTP email to {}", purpose.name(), maskEmail(toEmail));
        } catch (MailException | MessagingException ex) {
            log.error("Failed to send {} OTP email to {}: {}", purpose.name(), maskEmail(toEmail), ex.getMessage());
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Failed to send verification email. Please try again later.",
                    ex
            );
        }
    }

    private String buildOtpHtml(String purposeLabel, String actionText, String otpCode, int expirationMinutes) {
        return """
                <!DOCTYPE html>
                <html lang="en">
                <head><meta charset="UTF-8"></head>
                <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; background-color: #f9fafb; margin: 0; padding: 24px;">
                  <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 32px;">
                    <h2 style="margin: 0 0 8px; font-size: 20px; color: #111827;">%s</h2>
                    <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.5; color: #4b5563;">%s</p>
                    <div style="background: #f3f4f6; border-radius: 6px; padding: 16px; text-align: center; margin-bottom: 24px;">
                      <span style="font-size: 32px; font-weight: 700; letter-spacing: 6px; color: #111827; font-family: monospace;">%s</span>
                    </div>
                    <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                      This code expires in <strong>%d minutes</strong>. Do not share it with anyone.
                    </p>
                    <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                      If you did not request this code, you can safely ignore this email.
                    </p>
                  </div>
                </body>
                </html>
                """.formatted(purposeLabel, actionText, otpCode, expirationMinutes);
    }

    private String maskEmail(String email) {
        if (email == null) {
            return "***";
        }
        int at = email.indexOf('@');
        if (at <= 1) {
            return "***" + (at >= 0 ? email.substring(at) : "");
        }
        return email.charAt(0) + "***" + email.substring(at);
    }
}
