# ---- Build stage ----
FROM eclipse-temurin:21-jdk-alpine AS builder
WORKDIR /app

# Copy Maven wrapper and pom.xml first for dependency layer caching
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

# Copy source and build fat JAR
COPY src src
RUN ./mvnw package -DskipTests -B

# ---- Runtime stage (Java 21 + embedded PostgreSQL) ----
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

RUN apk add --no-cache postgresql postgresql-contrib su-exec \
    && addgroup -S appgroup \
    && adduser -S appuser -G appgroup

COPY --from=builder /app/target/*.jar /app/app.jar
COPY docker-entrypoint.sh /app/docker-entrypoint.sh

RUN sed -i 's/\r$//' /app/docker-entrypoint.sh \
    && chmod +x /app/docker-entrypoint.sh

ENV POSTGRES_DB=upskill2 \
    POSTGRES_USER=postgres \
    POSTGRES_PASSWORD=postgres \
    PGDATA=/var/lib/postgresql/data \
    SERVER_PORT=8080

VOLUME ["/var/lib/postgresql/data"]

EXPOSE 8080

ENTRYPOINT ["/app/docker-entrypoint.sh"]
