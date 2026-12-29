-- OTP verification records for email verification and password reset
CREATE TABLE IF NOT EXISTS otp_verifications (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    purpose VARCHAR(50) NOT NULL,
    otp_hash VARCHAR(64) NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    invalidated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_otp_verifications_purpose
        CHECK (purpose IN ('EMAIL_VERIFICATION', 'PASSWORD_RESET')),
    CONSTRAINT chk_otp_verifications_attempts
        CHECK (failed_attempts >= 0 AND max_attempts > 0)
);

-- Lookup by email and purpose for verification and cooldown checks
CREATE INDEX IF NOT EXISTS idx_otp_verifications_email_purpose_created
    ON otp_verifications (email, purpose, created_at DESC);

-- Guarantee at most one active (unconsumed and non-invalidated) OTP per email and purpose
CREATE UNIQUE INDEX IF NOT EXISTS uq_otp_verifications_active_email_purpose
    ON otp_verifications (email, purpose)
    WHERE consumed_at IS NULL AND invalidated_at IS NULL;

-- Fast cleanup of expired or consumed records
CREATE INDEX IF NOT EXISTS idx_otp_verifications_expires_at
    ON otp_verifications (expires_at);

-- Grandfather existing users as email-verified; new registrations in Phase 2 will default to FALSE
UPDATE users
SET email_verified = TRUE
WHERE email_verified = FALSE OR email_verified IS NULL;
