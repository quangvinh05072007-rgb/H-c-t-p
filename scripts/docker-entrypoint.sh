#!/bin/sh
set -eu
# Refuse a wrong mount before changing ownership. Runtime is unprivileged.
if [ "$SMARTEXAM_DATA_DIR" != "/var/data" ]; then
  echo "Docker image requires SMARTEXAM_DATA_DIR=/var/data" >&2
  exit 1
fi
node --input-type=module -e "import {resolveDataDir} from './server/modules/operations/dataSafety.mjs'; resolveDataDir('/app')"
if [ "$(id -u)" = 0 ]; then
  mkdir -p /var/data/uploads /var/data/backups
  chown node:node /var/data /var/data/uploads /var/data/backups
  chmod 700 /var/data /var/data/uploads /var/data/backups
  exec gosu node "$@"
fi
exec "$@"
