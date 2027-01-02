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
    docker compose up -d --wait --remove-orphans astrologue_pb starluck2 kerykeion
    # The healthcheck passes even when the database cannot be read, so check
    # that a real query succeeds before starting the app.
    just pb-check
    cd hugewitch-astro && STARLUCK_API_URL=http://127.0.0.1:8003/api/v1 KERYKEION_API_URL=http://127.0.0.1:8004 npm run dev

pb-check:
    #!/usr/bin/env bash
    set -euo pipefail
    if docker compose exec -T astrologue_pb \
        wget -qO- http://127.0.0.1:8080/api/collections/people/records \
        > /tmp/pb-check.json; then
        echo "PocketBase is serving records."
    else
        echo "PocketBase is not serving records."
        echo "Response: $(cat /tmp/pb-check.json 2>/dev/null | head -c 300)"
        echo "Logs: docker compose logs astrologue_pb --tail 40"
        exit 1
    fi

pb-reset:
    #!/usr/bin/env bash
    set -euo pipefail
    echo ""
    echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
    echo "WARNING: This will PERMANENTLY DELETE ALL PocketBase data!"
    echo "- All user accounts (including superusers)"
    echo "- All people/records (birth data, charts, etc.)"
    echo "- All cache data"
    echo "- This action CANNOT be undone!"
    echo ""
    echo "The volume 'hugewitch_astrologue_pb_data' will be deleted and recreated."
    echo ""
    echo "If you have important data, BACKUP FIRST using 'just pb-backup'."
    echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
    read -r -p "Type 'YES' to confirm deletion of all PocketBase data: " answer
    if [ "$answer" != "YES" ]; then
        echo "Aborted. No data was deleted."
        exit 0
    fi
    docker compose stop astrologue_pb
    docker compose rm -f astrologue_pb
    docker volume rm hugewitch_astrologue_pb_data
    docker volume create hugewitch_astrologue_pb_data
    echo "Volume deleted and recreated with fresh schema."
    echo "Run 'just dev' to start with the new empty PocketBase instance."

pb-backup:
    #!/usr/bin/env bash
    set -euo pipefail
    BACKUP_DIR="${HOME}/astrologue/backups/pocketbase"
    mkdir -p "$BACKUP_DIR"
    echo "Backing up PocketBase data to $BACKUP_DIR..."
    docker run --rm \
        -v hugewitch_astrologue_pb_data:/data \
        -v "$BACKUP_DIR:/backup" \
        alpine \
        tar czf /backup/pb_backup_$(date +%Y%m%d_%H%M%S).tar.gz -C /data .
    echo "Backup complete. File: pb_backup_$(date +%Y%m%d_%H%M%S).tar.gz"
    echo "To restore later, run: just pb-restore pb_backup_*.tar.gz"

pb-restore:
    #!/usr/bin/env bash
    set -eo pipefail
    BACKUP_FILE="${1:-}"
    if [ -z "$BACKUP_FILE" ]; then
        echo "Usage: just pb-restore <backup_file>"
        echo "Available backups:"
        ls -t "${HOME}/astrologue/backups/pocketbase"/pb_backup_*.tar.gz 2>/dev/null || echo "No backups found"
        exit 1
    fi
    BACKUP_PATH="${HOME}/astrologue/backups/pocketbase/${BACKUP_FILE}"
    if [ ! -f "$BACKUP_PATH" ]; then
        echo "Error: Backup file not found at $BACKUP_PATH"
        exit 1
    fi
    echo "Restoring PocketBase data from $BACKUP_FILE..."
    docker compose stop astrologue_pb
    docker volume rm hugewitch_astrologue_pb_data
    docker volume create hugewitch_astrologue_pb_data
    docker run --rm \
        -v hugewitch_astrologue_pb_data:/data \
        -v "${HOME}/astrologue/backups/pocketbase:/backup" \
        alpine \
        tar xzf /backup/${BACKUP_FILE##*/} -C /data
    echo "Restore complete. Run 'just dev' to start with the restored data."

dev-stop:
    cd hugewitch-astro && npx astro dev stop || true
    pkill -f "astro dev" || true
    docker compose stop astrologue_pb starluck2 kerykeion

deploy:
    # backup PocketBase data before deploying
    @mkdir -p ${HOME}/astrologue/backups/pocketbase
    docker run --rm \
        -v hugewitch_astrologue_pb_data:/data \
        -v ${HOME}/astrologue/backups/pocketbase:/backup \
        alpine \
        tar czf /backup/pb_backup_$(date +%Y%m%d_%H%M%S).tar.gz -C /data .
    docker network create mop_proxy 2>/dev/null || true
    docker network create mop_internal 2>/dev/null || true
    docker compose --profile prod up -d --build --remove-orphans

starluck:
    docker compose up -d --wait starluck2

starluck-stop:
    docker compose stop starluck2

kerykeion:
    docker compose up -d --wait kerykeion

kerykeion-stop:
    docker compose stop kerykeion