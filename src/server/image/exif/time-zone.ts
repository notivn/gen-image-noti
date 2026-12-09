// Resolves the UTC offset (minutes) of an IANA time zone at a given instant,
// so EXIF wall-clock times do not depend on the process TZ (worker runs UTC).
// Pure: uses Intl only.

export const DEFAULT_EXIF_TIME_ZONE = "Asia/Ho_Chi_Minh"

/**
 * Offset in minutes east of UTC (Asia/Ho_Chi_Minh = 420). Unknown zones fall
 * back to `fallbackMinutes` (default +07:00) instead of throwing.
 */
export function timeZoneOffsetMinutes(
  timeZone: string,
  at: Date | number = Date.now(),
  fallbackMinutes = 420
): number {
  const instant = at instanceof Date ? at.getTime() : at
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(instant))
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((p) => p.type === type)?.value ?? NaN)
    const wall = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour"),
      get("minute"),
      get("second")
    )
    const truncated = Math.floor(instant / 1000) * 1000
    const minutes = Math.round((wall - truncated) / 60_000)
    return Number.isFinite(minutes) ? minutes : fallbackMinutes
  } catch {
    return fallbackMinutes
  }
}
