
-- Migration V36: Major Project Capstone Questions (Per Track)
-- Table nbame is major_project_questions
-- Seeds 5 projects for the 'backend-development' track.

CREATE TABLE IF NOT EXISTS major_project_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    track_id UUID NOT NULL,
    question_number INTEGER NOT NULL,
    title VARCHAR(200) NOT NULL,
    question_text TEXT NOT NULL,
    requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_major_project_questions_track
        FOREIGN KEY (track_id)
        REFERENCES tracks(id)
        ON DELETE CASCADE,

    CONSTRAINT uq_major_project_questions_track_number
        UNIQUE (track_id, question_number),

    CONSTRAINT chk_major_project_question_number_positive
        CHECK (question_number > 0)
);

CREATE INDEX IF NOT EXISTS idx_major_project_questions_track
    ON major_project_questions(track_id);


-- Seed 5  project questions for 'backend-development'

INSERT INTO major_project_questions (
    id,
    track_id,
    question_number,
    title,
    question_text,
    requirements
)
SELECT
    mapping.id,
    tracks.id,
    mapping.question_number,
    mapping.title,
    mapping.question_text,
    mapping.requirements::jsonb
FROM (
    VALUES

    (
        '90000000-0000-0000-0000-000000000001'::UUID,
        'backend-development',
        1,
        'Library Management System',
        'Design and build a Spring Boot and PostgreSQL REST API for a Library Management System. Librarians should manage books, authors, and categories, while members can search the catalog, borrow available copies, return books, and settle automatically calculated overdue fines. Ensure stock updates are transaction-safe so two members cannot borrow the last available copy concurrently.',
        '[
            "Java OOP & Collections: Model domain entities cleanly, define an interface-based FineCalculationStrategy with custom exceptions, and use Map/Set/sorting for in-memory category counts and overdue member summaries.",
            "3NF Database & JPA: Design normalized Flyway migrations (books, authors, borrow_records, fines) with PK/FK/unique ISBN constraints, JPA @OneToMany/@ManyToOne mappings, and JOIN aggregation queries.",
            "ACID Transactions: Execute borrow and return workflows inside @Transactional so available copy counts never drop below zero under concurrent requests.",
            "REST API & Security: Expose GET/POST/PUT/PATCH/DELETE endpoints with proper status codes (200/201/400/401/403/404/409), search/pagination, and stateless JWT auth distinguishing ADMIN (librarian) and MEMBER roles.",
            "Testing: Write JUnit 5 + Mockito unit tests for borrow/return/fine logic and MockMvc integration tests for protected endpoints.",
            "Docker & CI/CD: Containerize with a Dockerfile and docker-compose.yml (Spring Boot + PostgreSQL) and add a GitHub Actions workflow that compiles and runs tests on push."
        ]'
    ),

    (
        '90000000-0000-0000-0000-000000000002'::UUID,
        'backend-development',
        2,
        'E-Commerce Order & Inventory Backend',
        'Design and build a Spring Boot and PostgreSQL REST API for an E-Commerce Order and Inventory System. Sellers can manage products and stock quantities, while customers can browse the catalog, manage a shopping cart, place multi-item orders, and view or cancel orders. Checkout must validate stock atomically and roll back all inventory deductions if any item fails or an order is cancelled.',
        '[
            "Java OOP & Collections: Apply clean OOP modeling, an interface-based DiscountPricingStrategy with custom domain exceptions, and Map/List/sorting to group cart items and compute top-selling products.",
            "3NF Database & JPA: Design normalized Flyway migrations (products, cart_items, orders, order_items) with PK/FK/CHECK (stock >= 0) constraints, JPA relationships, and JOIN sales-summary queries.",
            "ACID Transactions: Wrap order checkout and cancellation inside @Transactional with concurrency-safe stock updates and an idempotency key to prevent duplicate orders.",
            "REST API & Security: Expose GET/POST/PUT/PATCH/DELETE endpoints with proper status codes (200/201/400/401/403/404/409), filtering/pagination, and stateless JWT auth with SELLER/ADMIN vs CUSTOMER ownership guards.",
            "Testing: Write JUnit 5 + Mockito unit tests for checkout/rollback rules and MockMvc integration tests for authorization and validation.",
            "Docker & CI/CD: Containerize with a Dockerfile and docker-compose.yml (Spring Boot + PostgreSQL) and add a GitHub Actions workflow that compiles and runs tests on push."
        ]'
    ),

    (
        '90000000-0000-0000-0000-000000000003'::UUID,
        'backend-development',
        3,
        'Digital Wallet & Ledger API',
        'Design and build a Spring Boot and PostgreSQL REST API for a Digital Wallet and Peer-to-Peer Transfer System. Authenticated users should maintain a wallet, deposit funds, transfer money to other users, and inspect an immutable double-entry transaction ledger. Every transfer must execute atomically and prevent negative balances, double-spending, or duplicate execution on retries.',
        '[
            "Java OOP & Collections: Apply encapsulation/immutability principles, an interface-based TransferFeePolicy with custom domain exceptions, and Map/Set/sorting to aggregate monthly category statements.",
            "3NF Database & JPA: Design normalized Flyway migrations (wallets, transactions, ledger_entries) recording DEBIT/CREDIT rows with PK/FK/CHECK (balance >= 0) constraints, JPA mappings, and JOIN ledger queries.",
            "ACID Transactions: Execute transfers inside @Transactional using database/optimistic locking (@Version) and a unique idempotency key so concurrent or retried transfers never corrupt balances.",
            "REST API & Security: Expose GET/POST/PUT/PATCH/DELETE endpoints with proper status codes (200/201/400/401/403/404/409), date/status filters with pagination, and stateless JWT auth with strict wallet IDOR ownership checks.",
            "Testing: Write JUnit 5 + Mockito unit tests for insufficient funds, self-transfer rejection, and fee logic plus MockMvc integration tests.",
            "Docker & CI/CD: Containerize with a Dockerfile and docker-compose.yml (Spring Boot + PostgreSQL) and add a GitHub Actions workflow that compiles and runs tests on push."
        ]'
    ),

    (
        '90000000-0000-0000-0000-000000000004'::UUID,
        'backend-development',
        4,
        'Team Task & Issue Tracker Backend',
        'Design and build a Spring Boot and PostgreSQL REST API for a Collaborative Task and Issue Tracker. Users can create projects, manage team memberships with roles, create and assign issues, transition issues through validated workflow states (OPEN, IN_PROGRESS, REVIEW, DONE), and post comments while recording a complete activity audit log.',
        '[
            "Java OOP & Collections: Model clear domain objects, an interface-based IssueTransitionValidator with custom exceptions, and Map/Set/sorting to build grouped sprint boards and priority queues.",
            "3NF Database & JPA: Design normalized Flyway migrations (projects, project_members, issues, comments, activity_logs) with PK/FK/composite unique membership constraints, JPA mappings, and JOIN workload queries.",
            "ACID Transactions: Wrap status updates and activity-log writes inside a single @Transactional boundary so state changes and audit entries always commit or roll back together.",
            "REST API & Security: Expose GET/POST/PUT/PATCH/DELETE endpoints with proper status codes (200/201/400/401/403/404/409), multi-filter issue search/pagination, and stateless JWT auth enforcing OWNER/MEMBER/VIEWER RBAC.",
            "Testing: Write JUnit 5 + Mockito unit tests for workflow state transitions/permissions and MockMvc integration tests for project access control.",
            "Docker & CI/CD: Containerize with a Dockerfile and docker-compose.yml (Spring Boot + PostgreSQL) and add a GitHub Actions workflow that compiles and runs tests on push."
        ]'
    ),

    (
        '90000000-0000-0000-0000-000000000005'::UUID,
        'backend-development',
        5,
        'Event Ticketing & Seat Reservation Backend',
        'Design and build a Spring Boot and PostgreSQL REST API for an Event Ticketing and Seat Reservation System. Organizers can publish events and configure numbered venue seats, while attendees can search events, temporarily hold available seats, confirm paid bookings, or cancel reservations with guarantees that two users can never book the same seat.',
        '[
            "Java OOP & Collections: Use clean domain modeling, an interface-based TicketPricingStrategy with custom exceptions, and Map/Set/sorting to group seat maps by section and rank available sections.",
            "3NF Database & JPA: Design normalized Flyway migrations (events, seats, bookings, booking_seats) with PK/FK/unique (event_id, seat_number) constraints, JPA mappings, and JOIN occupancy/revenue queries.",
            "ACID Transactions: Execute seat holds, confirmations, and cancellations inside @Transactional with expiry checks and row/version locking so double-booking is impossible.",
            "REST API & Security: Expose GET/POST/PUT/PATCH/DELETE endpoints with proper status codes (200/201/400/401/403/404/409), event search/pagination, and stateless JWT auth separating ORGANIZER and ATTENDEE permissions.",
            "Testing: Write JUnit 5 + Mockito unit tests for hold expiry/cancellation/double-booking guards and MockMvc integration tests for booking endpoints.",
            "Docker & CI/CD: Containerize with a Dockerfile and docker-compose.yml (Spring Boot + PostgreSQL) and add a GitHub Actions workflow that compiles and runs tests on push."
        ]'
    )

) AS mapping(id, track_slug, question_number, title, question_text, requirements)
JOIN tracks ON tracks.slug = mapping.track_slug
ON CONFLICT (track_id, question_number) DO NOTHING;
