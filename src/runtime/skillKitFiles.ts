import { CliUsageError } from "./errors"

/** The only files of a scan Skill Kit, with the byte limits the server enforces (`ScanKitFilesStore`). */
export const KIT_FILE_LIMITS: Readonly<Record<string, number>> = {
  "kit.json": 16 * 1024,
  "icon.avif": 30 * 1024,
  "README.md": 64 * 1024,
}

export const KIT_DESCRIPTION_MAX_LENGTH = 500
export const KIT_METADATA_SCHEMA_VERSION = 1

export const KIT_FILE_NAMES = Object.keys(KIT_FILE_LIMITS)

/** Checks the file name against the three names the server accepts. */
export function requireKitFileName(value: string): string {
  const name = value.trim()
  if (!Object.prototype.hasOwnProperty.call(KIT_FILE_LIMITS, name)) {
    throw new CliUsageError(`--name must be one of ${KIT_FILE_NAMES.join(", ")}.`)
  }
  return name
}

/** True when the bytes start like an ISO base media file with an AVIF brand (`ftyp` box, brand `avif` or `avis`). */
export function looksLikeAvif(bytes: Uint8Array): boolean {
  if (bytes.length < 12) {
    return false
  }
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  return text(4, 8) === "ftyp" && (text(8, 12) === "avif" || text(8, 12) === "avis")
}

/** The `kit.json` content of a scan Kit holding only a description. */
export function buildKitJson(description: string): Uint8Array {
  const trimmed = description.trim()
  if (trimmed.length > KIT_DESCRIPTION_MAX_LENGTH) {
    throw new CliUsageError(`--description must be at most ${KIT_DESCRIPTION_MAX_LENGTH} characters (got ${trimmed.length}).`)
  }
  return new TextEncoder().encode(`${JSON.stringify({ schemaVersion: KIT_METADATA_SCHEMA_VERSION, description: trimmed }, null, 2)}\n`)
}

/** Refuses a kit file the server would drop, before any backend call. */
export function validateKitFile(name: string, bytes: Uint8Array): void {
  const limit = KIT_FILE_LIMITS[name]
  if (bytes.length === 0) {
    throw new CliUsageError(`${name} is empty.`)
  }
  if (bytes.length > limit) {
    throw new CliUsageError(`${name} is ${bytes.length} bytes; the limit is ${limit} bytes (${limit / 1024} KiB).`)
  }

  if (name === "icon.avif" && !looksLikeAvif(bytes)) {
    throw new CliUsageError("icon.avif must be a valid AVIF image (the file does not start with an AVIF `ftyp` box). Draw it 256x256 and square.")
  }

  if (name === "kit.json") {
    let parsed: unknown
    try {
      parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    } catch {
      throw new CliUsageError("kit.json must be valid UTF-8 JSON.")
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new CliUsageError("kit.json must be a JSON object.")
    }
    const record = parsed as Record<string, unknown>
    if (record.schemaVersion !== KIT_METADATA_SCHEMA_VERSION) {
      throw new CliUsageError(`kit.json needs "schemaVersion": ${KIT_METADATA_SCHEMA_VERSION}.`)
    }
    if (record.description !== undefined) {
      if (typeof record.description !== "string") {
        throw new CliUsageError("kit.json `description` must be a string.")
      }
      if (record.description.length > KIT_DESCRIPTION_MAX_LENGTH) {
        throw new CliUsageError(`kit.json \`description\` must be at most ${KIT_DESCRIPTION_MAX_LENGTH} characters (got ${record.description.length}).`)
      }
    }
  }
}
