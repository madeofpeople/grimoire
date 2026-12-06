dev:
    #!/usr/bin/env bash
    set -euo pipefail
    docker network create mop_proxy 2>/dev/null || true
    docker network create mop_internal 2>/dev/null || true
    docker compose --profile prod stop grimoire 2>/dev/null || true
    if lsof -nP -iTCP:4321 -sTCP:LISTEN >/dev/null 2>&1; then
        echo "Port 4321 is already in use:"
        lsof -nP -iTCP:4321 -sTCP:LISTEN
        echo "Free it (e.g. stop the VS Code Live Preview / port forward) and run just dev again."
        exit 1
    fi
    docker compose up -d --wait grimoire_pb starluck
    cd hugewitch-astro && npm run dev

dev-stop:
    cd hugewitch-astro && npx astro dev stop || true
    pkill -f "astro dev" || true
    docker compose stop grimoire_pb starluck

deploy:
    docker compose --profile prod up -d --build

starluck:
    docker compose up -d --wait starluck

starluck-stop:
    docker compose stop starluck
