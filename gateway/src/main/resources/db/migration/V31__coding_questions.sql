 -- =============================================================================
 -- Migration V31: Coding Practice Questions (Backend Track)
 -- 1 new table: coding_questions (each question belongs to exactly one skill)
 -- 48 questions seeded, joined to skills by slug (same approach as V7 / V10)
 -- =============================================================================

 CREATE TABLE IF NOT EXISTS coding_questions (
     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
     skill_id UUID NOT NULL,
     question_number INTEGER NOT NULL,
     question_text TEXT NOT NULL,
     is_active BOOLEAN NOT NULL DEFAULT TRUE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

     CONSTRAINT fk_coding_questions_skill
         FOREIGN KEY (skill_id)
         REFERENCES skills(id)
         ON DELETE CASCADE,

     CONSTRAINT uq_coding_questions_skill_number
         UNIQUE (skill_id, question_number)
 );

 -- -----------------------------------------------------------------------------
 -- Seed data: each row is matched to its skill using the skill slug from V4
 -- -----------------------------------------------------------------------------
 INSERT INTO coding_questions (id, skill_id, question_number, question_text)

 SELECT
     mapping.id,
     skills.id,
     mapping.question_number,
     mapping.question_text

 FROM (
     VALUES

     -- CATEGORY 1: Programming Fundamentals (Java)

     -- Skill 1: Variables and Data Types
     (
         '80000000-0000-0000-0000-000000000001'::UUID,
         'variables-data-types',
         1,
         'Create a student record using int, double, boolean, char and String. Display the values, include an object and a null reference, convert a number using widening and narrowing, and demonstrate a wrapper class with autoboxing and unboxing. Add a short comment explaining primitive/reference types and stack vs. heap.'
     ),

     -- Skill 2: Operators and Expressions
     (
         '80000000-0000-0000-0000-000000000002'::UUID,
         'operators-expressions',
         1,
         'Create a shop-bill calculator. Use arithmetic, relational and logical operators to calculate the bill and discount. Also demonstrate precedence with parentheses, increment/decrement, ternary, compound assignment and one bitwise operation.'
     ),

     -- Skill 3: Conditional Statements
     (
         '80000000-0000-0000-0000-000000000003'::UUID,
         'conditional-statements',
         1,
         'Create a marks-and-menu program using if, else-if, else, nested if and combined boolean conditions. Use switch for the menu, show fall-through, and include a switch expression if your Java version supports it.'
     ),

     -- Skill 4: Loops
     (
         '80000000-0000-0000-0000-000000000004'::UUID,
         'loops',
         1,
         'Ask for marks and process them using for, while, do-while and for-each loops. Use break and continue where suitable, print a pattern with nested loops, and traverse a 2D marks array.'
     ),

     -- Skill 5: Methods and Functions
     (
         '80000000-0000-0000-0000-000000000005'::UUID,
         'methods-functions',
         1,
         'Create a marks utility with methods to calculate total, average and pass/fail. Use parameters, return values, void, early return, overloaded methods, varargs, and a small recursive method. Add a comment showing that Java passes arguments by value.'
     ),

     -- Skill 6: Arrays and Strings
     (
         '80000000-0000-0000-0000-000000000006'::UUID,
         'arrays-strings',
         1,
         'Store student marks in 1D and 2D arrays, traverse them and use an Arrays utility. Then process a student''s name using substring, split and comparison; show String immutability and build an updated message with StringBuilder.'
     ),

     -- CATEGORY 2: Object-Oriented Programming and Java

     -- Skill 7: Classes and Objects
     (
         '80000000-0000-0000-0000-000000000007'::UUID,
         'classes-objects',
         1,
         'Create a Student class with fields and methods. Make objects using default and parameterized constructors, use this and constructor chaining, and demonstrate a static variable, static method and static block.'
     ),

     -- Skill 8: Encapsulation
     (
         '80000000-0000-0000-0000-000000000008'::UUID,
         'encapsulation',
         1,
         'Create a BankAccount class with private data and validated getters/setters. Demonstrate private, default, protected and public access, then create an immutable account-summary class using final fields and defensive copies.'
     ),

     -- Skill 9: Inheritance
     (
         '80000000-0000-0000-0000-000000000009'::UUID,
         'inheritance',
         1,
         'Create a Person parent class and Student child class using extends. Show the IS-A relationship and an inherited Object method. Use super for a parent constructor and method, show constructor order, override a method, and include a final method.'
     ),

     -- Skill 10: Polymorphism
     (
         '80000000-0000-0000-0000-000000000010'::UUID,
         'polymorphism',
         1,
         'Create a Notification base class with overloaded methods and child classes that override a method. Call child objects through parent references and demonstrate compile-time/runtime polymorphism, upcasting, safe downcasting with instanceof and dynamic method dispatch.'
     ),

     -- Skill 11: Abstraction and Interfaces
     (
         '80000000-0000-0000-0000-000000000011'::UUID,
         'abstraction-interfaces',
         1,
         'Create an abstract Shape class with abstract and concrete methods. Implement it in two classes, then use multiple interfaces with default and static methods. Include a functional interface and use it with a lambda.'
     ),

     -- Skill 12: Exception Handling
     (
         '80000000-0000-0000-0000-000000000012'::UUID,
         'exception-handling',
         1,
         'Write a program that handles invalid input with try, multiple catch blocks and finally. Include checked and unchecked exceptions, use try-with-resources, and create a custom exception extending Exception that is declared with throws.'
     ),

     -- CATEGORY 3: Java Collections and Problem Solving

     -- Skill 13: List, Set and Map
     (
         '80000000-0000-0000-0000-000000000013'::UUID,
         'list-set-map',
         1,
         'Create a course manager. Use ArrayList and LinkedList to add, retrieve, update, remove and iterate through courses. Store unique course codes with HashSet, LinkedHashSet and TreeSet, map learner IDs with HashMap and TreeMap, and use a Collections utility.'
     ),

     -- Skill 14: HashMap Internals
     (
         '80000000-0000-0000-0000-000000000014'::UUID,
         'hashmap-internals',
         1,
         'Create a HashMap using a custom key class that overrides equals and hashCode. Add, retrieve and remove records. Show a collision and explain in comments buckets, the node array, linked-list/tree bins, resizing and load factor.'
     ),

     -- Skill 15: Sorting and Searching
     (
         '80000000-0000-0000-0000-000000000015'::UUID,
         'sorting-searching',
         1,
         'Store student records and sort them using Comparable, Comparator and Collections.sort. Implement iterative and recursive binary search, demonstrate bubble, merge and quick sort, and state the Big-O time complexity of each sorting/searching approach.'
     ),

     -- CATEGORY 4: Database Management

     -- Skill 16: Relational Database Concepts
     (
         '80000000-0000-0000-0000-000000000016'::UUID,
         'relational-database-concepts',
         1,
         'Design Student, Course and Enrolment tables. Write their columns and suitable data types, identify candidate, primary and unique keys, and show one-to-one, one-to-many and many-to-many relationships.'
     ),

     -- Skill 17: SQL Fundamentals
     (
         '80000000-0000-0000-0000-000000000017'::UUID,
         'sql-fundamentals',
         1,
         'Using a student table, write SQL queries with SELECT, WHERE, ORDER BY and LIMIT. Insert, update and delete records, then use DISTINCT, GROUP BY, aggregate functions and HAVING to prepare a summary.'
     ),

     -- Skill 18: Joins and Subqueries
     (
         '80000000-0000-0000-0000-000000000018'::UUID,
         'joins-subqueries',
         1,
         'Create Student and Department tables. Use INNER JOIN and LEFT JOIN with ON, then write scalar, IN, EXISTS and correlated subqueries. Add a self-join with aliases to display an employee-manager hierarchy.'
     ),

     -- Skill 19: Primary and Foreign Keys
     (
         '80000000-0000-0000-0000-000000000019'::UUID,
         'primary-foreign-keys',
         1,
         'Create related tables with primary keys (including auto-increment and UUID examples) and foreign keys. Demonstrate referential integrity, ON DELETE/ON UPDATE, NOT NULL, UNIQUE and CHECK constraints, and add an index.'
     ),

     -- Skill 20: Database Normalization
     (
         '80000000-0000-0000-0000-000000000020'::UUID,
         'database-normalization',
         1,
         'Take a table containing repeated student and course details and convert it into 1NF, 2NF and 3NF. Show the resulting tables and briefly state when denormalization may be useful.'
     ),

     -- Skill 21: Transactions and ACID
     (
         '80000000-0000-0000-0000-000000000021'::UUID,
         'transactions-acid-properties',
         1,
         'Write a money-transfer transaction using BEGIN, SAVEPOINT, COMMIT and ROLLBACK. In comments, explain ACID and describe dirty, non-repeatable and phantom reads, isolation levels and locks.'
     ),

     -- CATEGORY 5: Networking and API Development

     -- Skill 22: How the Internet Works
     (
         '80000000-0000-0000-0000-000000000022'::UUID,
         'how-internet-works',
         1,
         'Write a small program or script that takes a domain name and looks up its IP address using DNS. Then describe the request journey through packets and routers, compare TCP and UDP, and identify common network ports.'
     ),
     (
         '80000000-0000-0000-0000-000000000023'::UUID,
         'how-internet-works',
         2,
         'Extend your example with a short request-flow explanation: show where DNS resolution happens, how packets travel through routers, and why an application might choose TCP or UDP for a connection.'
     ),

     -- Skill 23: Client-Server Architecture
     (
         '80000000-0000-0000-0000-000000000024'::UUID,
         'client-server-architecture',
         1,
         'Create a simple client-server example that sends a request and receives a response. Identify the client and server responsibilities and show how the request/response cycle works.'
     ),
     (
         '80000000-0000-0000-0000-000000000025'::UUID,
         'client-server-architecture',
         2,
         'Extend the example to explain stateless requests, cookies and sessions. Add a simple architecture sketch or comments showing where a proxy, reverse proxy and load balancer fit, and how they support scaling.'
     ),

     -- Skill 24: HTTP and HTTPS
     (
         '80000000-0000-0000-0000-000000000026'::UUID,
         'http-https',
         1,
         'Send an HTTP request to a public test endpoint and display the request method, request headers, response headers and content type.'
     ),
     (
         '80000000-0000-0000-0000-000000000027'::UUID,
         'http-https',
         2,
         'Send an HTTPS request and explain the TLS handshake, encryption, certificate authorities and certificate validation. Add a short note on HTTPS setup and HSTS.'
     ),

     -- Skill 25: REST API Architecture
     (
         '80000000-0000-0000-0000-000000000028'::UUID,
         'rest-api-architecture',
         1,
         'Design a stateless REST API for courses. Define resource-based noun URLs, one nested resource URL, and example JSON responses.'
     ),
     (
         '80000000-0000-0000-0000-000000000029'::UUID,
         'rest-api-architecture',
         2,
         'Extend the API design with URL or header versioning, pagination and simple HATEOAS links in the JSON response.'
     ),

     -- Skill 26: HTTP Methods and Status Codes
     (
         '80000000-0000-0000-0000-000000000030'::UUID,
         'http-methods-status-codes',
         1,
         'Create CRUD endpoints for students using GET, POST, PUT, PATCH and DELETE. Show what each method does with a sample request.'
     ),
     (
         '80000000-0000-0000-0000-000000000031'::UUID,
         'http-methods-status-codes',
         2,
         'Return suitable 2xx, 4xx and 5xx status codes for success and error cases. Identify which methods are safe/idempotent and explain when a client can safely retry a request.'
     ),

     -- Skill 27: Authentication and Authorization
     (
         '80000000-0000-0000-0000-000000000032'::UUID,
         'authentication-authorization',
         1,
         'Create a login flow that stores passwords using salted BCrypt hashing. Demonstrate session cookies and server-side session state.'
     ),
     (
         '80000000-0000-0000-0000-000000000033'::UUID,
         'authentication-authorization',
         2,
         'Add JWT creation and validation with signing and expiry. Use access and refresh tokens, and demonstrate refresh-token rotation and revocation.'
     ),
     (
         '80000000-0000-0000-0000-000000000034'::UUID,
         'authentication-authorization',
         3,
         'Protect selected endpoints using roles and authorities. Show the difference between authentication and authorization.'
     ),

     -- CATEGORY 6: Spring Boot and Backend Development

     -- Skill 28: Spring Framework and IoC
     (
         '80000000-0000-0000-0000-000000000035'::UUID,
         'spring-framework-ioc',
         1,
         'Create a small Spring application where the container creates and provides a bean. Demonstrate IoC, BeanFactory and lazy loading.'
     ),
     (
         '80000000-0000-0000-0000-000000000036'::UUID,
         'spring-framework-ioc',
         2,
         'Use ApplicationContext to configure and retrieve a bean. Show bean instantiation, initialization, destruction and lifecycle callbacks.'
     ),

     -- Skill 29: Dependency Injection and Spring Beans
     (
         '80000000-0000-0000-0000-000000000037'::UUID,
         'dependency-injection-spring-beans',
         1,
         'Create a service that needs a repository. Demonstrate constructor, setter and field injection, and identify which approach you would choose for a required dependency.'
     ),
     (
         '80000000-0000-0000-0000-000000000038'::UUID,
         'dependency-injection-spring-beans',
         2,
         'Register beans using @Component and @Bean. Demonstrate stereotypes, component scanning and Java-based configuration.'
     ),
     (
         '80000000-0000-0000-0000-000000000039'::UUID,
         'dependency-injection-spring-beans',
         3,
         'Show singleton, prototype, request and session bean scopes. Also define or demonstrate AuthenticationManager, AuthenticationProvider and PasswordEncoder beans.'
     ),

     -- Skill 30: Spring Boot and Auto-Configuration
     (
         '80000000-0000-0000-0000-000000000040'::UUID,
         'spring-boot-auto-configuration',
         1,
         'Build a basic Spring Boot application using a starter dependency, BOM and @SpringBootApplication. Show one example of conditional auto-configuration.'
     ),
     (
         '80000000-0000-0000-0000-000000000041'::UUID,
         'spring-boot-auto-configuration',
         2,
         'Use application.properties, profiles and externalized configuration to manage settings. Configure SecurityFilterChain with request rules and filters, set allowed CORS origins, and explain when CSRF protection is relevant.'
     ),

     -- Skill 31: Spring Data JPA and Hibernate
     (
         '80000000-0000-0000-0000-000000000042'::UUID,
         'spring-data-jpa-hibernate',
         1,
         'Create Student and Course entities using @Entity, @Id and @Column. Configure ddl-auto and a JpaRepository with a derived query and pagination.'
     ),
     (
         '80000000-0000-0000-0000-000000000043'::UUID,
         'spring-data-jpa-hibernate',
         2,
         'Connect the entities using OneToMany, ManyToOne and ManyToMany relationships. Demonstrate suitable cascade behaviour.'
     ),
     (
         '80000000-0000-0000-0000-000000000044'::UUID,
         'spring-data-jpa-hibernate',
         3,
         'Write a JPQL query with @Query, a native SQL query and a projection. Show lazy/eager fetching and explain an N+1 query example.'
     ),

     -- Skill 32: Unit and Integration Testing
     (
         '80000000-0000-0000-0000-000000000045'::UUID,
         'unit-integration-testing',
         1,
         'Write JUnit tests for a service using assertions, lifecycle methods and parameterized tests.'
     ),
     (
         '80000000-0000-0000-0000-000000000046'::UUID,
         'unit-integration-testing',
         2,
         'Use Mockito mocks, stubs and interaction verification. Then write a Spring Boot integration test using @SpringBootTest, MockMvc and a test database.'
     ),

     -- Skill 33: Docker and CI/CD
     (
         '80000000-0000-0000-0000-000000000047'::UUID,
         'docker-cicd',
         1,
         'Write a Dockerfile for a backend application. Build an image and run a container, identifying the base image and image layers.'
     ),
     (
         '80000000-0000-0000-0000-000000000048'::UUID,
         'docker-cicd',
         2,
         'Create a Docker Compose setup with multiple services, a network and persistent volumes. Then create a GitHub Actions workflow with build, test and deploy stages.'
     )

 ) AS mapping(id, skill_slug, question_number, question_text)

 JOIN skills
     ON skills.slug = mapping.skill_slug

 ON CONFLICT (skill_id, question_number) DO NOTHING;
