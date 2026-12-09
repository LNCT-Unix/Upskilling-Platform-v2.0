#!/bin/sh
set -eu

export POSTGRES_DB="${POSTGRES_DB:-upskill2}"
export POSTGRES_USER="${POSTGRES_USER:-postgres}"
export POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-postgres}"
export PGDATA="${PGDATA:-/var/lib/postgresql/data}"

mkdir -p /run/postgresql "$PGDATA"
chown -R postgres:postgres /run/postgresql "$PGDATA"
chmod 700 "$PGDATA"

if [ ! -s "$PGDATA/PG_VERSION" ]; then
    echo "[entrypoint] Initializing PostgreSQL cluster in $PGDATA..."
    su-exec postgres initdb -D "$PGDATA" --encoding=UTF8 --auth-local=trust --auth-host=scram-sha-256

    su-exec postgres pg_ctl -D "$PGDATA" -o "-c listen_addresses='127.0.0.1'" -w start

    if [ "$POSTGRES_USER" = "postgres" ]; then
        su-exec postgres psql -v ON_ERROR_STOP=1 --username postgres <<-EOSQL
            ALTER USER postgres WITH PASSWORD '${POSTGRES_PASSWORD}';
EOSQL
    else
        su-exec postgres psql -v ON_ERROR_STOP=1 --username postgres <<-EOSQL
            CREATE USER "${POSTGRES_USER}" WITH SUPERUSER PASSWORD '${POSTGRES_PASSWORD}';
EOSQL
    fi

    DB_EXISTS=$(su-exec postgres psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${POSTGRES_DB}'")
    if [ "$DB_EXISTS" != "1" ]; then
        su-exec postgres createdb -U postgres -O "$POSTGRES_USER" "$POSTGRES_DB"
    fi
else
    echo "[entrypoint] Starting existing PostgreSQL cluster in $PGDATA..."
    su-exec postgres pg_ctl -D "$PGDATA" -o "-c listen_addresses='127.0.0.1'" -w start
fi

until su-exec postgres pg_isready -h 127.0.0.1 -p 5432 -U "$POSTGRES_USER" >/dev/null 2>&1; do
    sleep 0.5
done
echo "[entrypoint] PostgreSQL is ready on 127.0.0.1:5432 (db=$POSTGRES_DB)."

export DB_URL="${DB_URL:-jdbc:postgresql://127.0.0.1:5432/${POSTGRES_DB}}"
export DB_USERNAME="${DB_USERNAME:-$POSTGRES_USER}"
export DB_PASSWORD="${DB_PASSWORD:-$POSTGRES_PASSWORD}"
export JWT_SECRET="${JWT_SECRET:-MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=}"

JAVA_PID=""
shutdown() {
    echo "[entrypoint] Shutting down..."
    if [ -n "$JAVA_PID" ] && kill -0 "$JAVA_PID" 2>/dev/null; then
        kill -TERM "$JAVA_PID"
        wait "$JAVA_PID" || true
    fi
    su-exec postgres pg_ctl -D "$PGDATA" -m fast -w stop || true
    exit 0
}
trap shutdown TERM INT

su-exec appuser java -jar /app/app.jar &
JAVA_PID=$!
wait "$JAVA_PID"
EXIT_CODE=$?

su-exec postgres pg_ctl -D "$PGDATA" -m fast -w stop || true
exit "$EXIT_CODE"
