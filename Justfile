dev:
    cd hugewitch-astro && npm run dev

dev-stop:
    pkill -f "astro dev" || true

starluck:
    docker compose up -d starluck

starluck-stop:
    docker compose stop starluck
