// Updater sidecar (update-system.md): watches system_update_requests and runs drain -> backup -> pull -> migrate ->
// restart -> healthcheck (rollback on failure). Not implemented yet - this placeholder keeps `pnpm build:scripts`
// (dist/updater.mjs) working; the update work package replaces it.
console.error(
  "[updater] chưa được cài đặt trong bản này (sẽ có ở gói Cập nhật hệ thống)"
)
process.exit(1)
