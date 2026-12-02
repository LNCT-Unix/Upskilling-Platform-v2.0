
--  GitHub Accounts and Linked Repositories (Sprint 3 - Git Repo Page)


CREATE TABLE IF NOT EXISTS github_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    github_user_id VARCHAR(255) NOT NULL,
    username VARCHAR(100) NOT NULL,
    encrypted_access_token TEXT NOT NULL,
    scopes VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_github_accounts_user UNIQUE (user_id),
    CONSTRAINT uq_github_accounts_github_user_id UNIQUE (github_user_id)
);

CREATE TABLE IF NOT EXISTS linked_repositories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    github_account_id UUID NOT NULL REFERENCES github_accounts(id) ON DELETE CASCADE,
    repository_id BIGINT NOT NULL,
    repository_name VARCHAR(255) NOT NULL,
    owner VARCHAR(100) NOT NULL,
    default_branch VARCHAR(100) NOT NULL DEFAULT 'main',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_linked_repositories_user_repo UNIQUE (user_id, repository_id)
);

CREATE INDEX IF NOT EXISTS idx_github_accounts_user_id ON github_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_linked_repositories_user_id ON linked_repositories(user_id);
CREATE INDEX IF NOT EXISTS idx_linked_repositories_github_account_id ON linked_repositories(github_account_id);
