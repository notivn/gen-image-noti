#!/bin/sh
# Gen Image by noti.vn - database + media backup (docs/sao-luu.md). Runs inside the `backup` service of
# docker-compose.yml (postgres alpine image: pg_dump, tar, gzip, find). POSIX sh, no bashisms.
#   backup.sh loop   every BACKUP_INTERVAL_SECONDS (default 86400): one backup, then rotation
#   backup.sh once   one backup + rotation now (sudo gen-image backup)
# Files in /backups (host: <install dir>/backups, root only):
#   genimage_YYYY-MM-DD_HHMMSS.dump     pg_dump custom format (restore: sudo gen-image restore)
#   media_YYYY-MM-DD_HHMMSS.tar.gz      the media volume (/data/media, read-only here) unless BACKUP_MEDIA=0
# Rotation: both kinds older than BACKUP_KEEP_DAYS days are deleted; stale *.partial files after 1 day.
# pre-update-*.dump files belong to the updater (it keeps the 3 newest); this script never deletes them.
# Never prints secrets: PGPASSWORD comes from the environment, only file names and sizes are logged.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
MEDIA_SRC="${MEDIA_SRC:-/data/media}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
WITH_MEDIA="${BACKUP_MEDIA:-1}"

case "$KEEP_DAYS" in '' | *[!0-9]*) KEEP_DAYS=14 ;; esac
case "$INTERVAL" in '' | *[!0-9]*) INTERVAL=86400 ;; esac
[ "$KEEP_DAYS" -ge 1 ] || KEEP_DAYS=1
[ "$INTERVAL" -ge 3600 ] || INTERVAL=3600

log() { printf '[backup] %s\n' "$*"; }
size_of() { du -h "$1" 2>/dev/null | cut -f1; }

backup_once() {
	umask 077
	mkdir -p "$BACKUP_DIR"
	stamp="$(date +%F_%H%M%S)"
	db_file="$BACKUP_DIR/genimage_$stamp.dump"
	status=0
	if pg_dump -Fc -Z 6 -f "$db_file.partial" && pg_restore --list "$db_file.partial" >/dev/null; then
		mv "$db_file.partial" "$db_file"
		log "ok $(basename "$db_file") ($(size_of "$db_file"))"
	else
		rm -f "$db_file.partial"
		log "FAILED: database dump" >&2
		status=1
	fi
	if [ "$WITH_MEDIA" != 0 ] && [ -d "$MEDIA_SRC" ]; then
		media_file="$BACKUP_DIR/media_$stamp.tar.gz"
		# relative paths (./originals/...): restore extracts into the media volume root
		if tar -C "$MEDIA_SRC" -czf "$media_file.partial" . && gzip -t "$media_file.partial"; then
			mv "$media_file.partial" "$media_file"
			log "ok $(basename "$media_file") ($(size_of "$media_file"))"
		else
			rm -f "$media_file.partial"
			log "FAILED: media archive" >&2
			status=1
		fi
	fi
	rotate
	return "$status"
}

rotate() {
	find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'genimage_*.dump' -o -name 'media_*.tar.gz' \) \
		-mtime +"$KEEP_DAYS" -print -delete | sed 's#.*/#[backup] removed old #'
	find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.partial' -mtime +1 -delete
}

case "${1:-loop}" in
once)
	backup_once
	;;
loop)
	log "every ${INTERVAL}s, keep ${KEEP_DAYS} days, media $([ "$WITH_MEDIA" != 0 ] && echo on || echo off)"
	# first run after a short delay (db healthy, not during a restart storm)
	sleep 60
	while true; do
		backup_once || true
		sleep "$INTERVAL"
	done
	;;
*)
	echo "usage: backup.sh [loop|once]" >&2
	exit 2
	;;
esac
