dev:
    #!/usr/bin/env bash
    set -euo pipefail
    docker network create mop_proxy 2>/dev/null || true
    docker network create mop_internal 2>/dev/null || true
    docker compose --profile prod stop astrologue 2>/dev/null || true
    if lsof -nP -iTCP:4321 -sTCP:LISTEN >/dev/null 2>&1; then
        echo "Port 4321 is already in use:"
        lsof -nP -iTCP:4321 -sTCP:LISTEN
        echo "Free it (e.g. stop the VS Code Live Preview / port forward) and run just dev again."
        exit 1
    fi
    docker compose up -d --wait astrologue_pb starluck2
    # The healthcheck passes even when the database cannot be read, so check
    # that a real query succeeds before starting the app.
    just pb-check
    cd hugewitch-astro && npm run dev

pb-check:
    #!/usr/bin/env bash
    set -euo pipefail
    url="http://127.0.0.1:8091/api/collections/people/records"
    status=$(curl -s -o /tmp/pb-check.json -w '%{http_code}' "$url" || echo 000)
    if [ "$status" != "200" ]; then
        echo "PocketBase is not serving records (HTTP $status)."
        echo "Response: $(cat /tmp/pb-check.json 2>/dev/null | head -c 300)"
        echo "Logs: docker compose logs astrologue_pb --tail 40"
        exit 1
    fi
    echo "PocketBase is serving records."

pb-reset:
    #!/usr/bin/env bash
    set -euo pipefail
    # Wipes the PocketBase data volume. The migrations rebuild the schema on
    # the next start; accounts and records are lost.
    echo "This deletes all PocketBase data (accounts, people, caches)."
    read -r -p "Type 'reset' to continue: " answer
    if [ "$answer" != "reset" ]; then
        echo "Aborted."
        exit 1
    fi
    docker compose stop astrologue_pb
    docker volume rm hugewitch_astrologue_pb_data
    echo "Volume removed. Run 'just dev' to recreate it with the schema."

dev-stop:
    cd hugewitch-astro && npx astro dev stop || true
    pkill -f "astro dev" || true
    docker compose stop astrologue_pb starluck2

deploy:
    docker compose --profile prod up -d --build

starluck:
    docker compose up -d --wait starluck2

starluck-stop:
    docker compose stop starluck2
