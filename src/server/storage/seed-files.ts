// Read-only access to the starter files shipped with the app (repo `seed/`, copied to /app/seed in the image).
// Only src/server/storage/** touches the filesystem (AGENTS.md rule 7); names are fixed in code, still checked so a
// path can never leave seed/.
import { readFile } from "node:fs/promises"
import path from "node:path"

/** seed/ root: repo root in dev and tests, /app in the image */
export function seedDir(): string {
  return path.join(/*turbopackIgnore: true*/ process.cwd(), "seed")
}

/** Bytes of seed/<folder>/<name>. Throws on a name that is not a plain file name. */
export async function readSeedFile(
  folder: string,
  name: string
): Promise<Buffer> {
  const plain = /^[a-z0-9][a-z0-9._-]*$/
  if (!plain.test(folder) || !plain.test(name) || name.includes(".."))
    throw new Error(`readSeedFile: invalid name ${folder}/${name}`)
  return readFile(path.join(seedDir(), folder, name))
}
