#!/bin/sh
set -eu

# The named volume mounted at /app/data may be created as root. Fix ownership
# once, then drop privileges so the app never runs as root.
DATA_DIR="${DATA_DIR:-/app/data}"
mkdir -p "$DATA_DIR"
chown -R node:node "$DATA_DIR"

exec setpriv --reuid=node --regid=node --init-groups "$@"
