#!/bin/sh
# Runs in the `backup` service.
set -u
while true; do
  file="/backups/hovorylka-$(date -u +%Y%m%d-%H%M%S).dump"
  # Custom format: compressed, restored with pg_restore.
  if pg_dump --format=custom --file="$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "Saved $file"
    find /backups -name 'hovorylka-*.dump' -mtime +7 -delete
  else
    rm -f "$file.tmp"
    echo "Backup failed" >&2
  fi
  sleep 86400
done
