// Column helpers shared by the schema files (copied from Ads-Agent-Simple src/server/db/schema/_shared.ts, v0.19.0).
import { type SQL, sql } from "drizzle-orm"
import { type AnyPgColumn, timestamp, uuid } from "drizzle-orm/pg-core"

/** uuid primary key, default uuidv7() (built into PostgreSQL 18). */
export const pkId = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)

export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const deletedAt = () => timestamp("deleted_at", { withTimezone: true })

/** timestamptz column (UTC) */
export const tz = (name: string) => timestamp(name, { withTimezone: true })

/**
 * `<col> in ('a','b',...)` for CHECK constraints, built from the `as const` arrays of ../enums.ts.
 * The values are compile-time constants of this repo (never user input) - safe to inline.
 */
export function inList(col: AnyPgColumn, values: readonly string[]): SQL {
  for (const v of values) {
    if (!/^[A-Za-z0-9_.:-]+$/.test(v))
      throw new Error(`inList: unsafe CHECK value ${JSON.stringify(v)}`)
  }
  return sql`${col} in (${sql.raw(values.map((v) => `'${v}'`).join(","))})`
}

/** same as inList but NULL is allowed */
export function nullOrInList(col: AnyPgColumn, values: readonly string[]): SQL {
  return sql`${col} is null or ${inList(col, values)}`
}

/** `col in (...)` fragment for partial-index predicates */
export function sqlValues(values: readonly string[]): SQL {
  for (const v of values) {
    if (!/^[A-Za-z0-9_.:-]+$/.test(v))
      throw new Error(`sqlValues: unsafe value ${JSON.stringify(v)}`)
  }
  return sql.raw(values.map((v) => `'${v}'`).join(","))
}
