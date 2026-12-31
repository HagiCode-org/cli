import { readFile } from "node:fs/promises"
import { CliUsageError } from "./errors"

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []

  // Read process.stdin at call time so tests and callers can substitute the stream.
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk)
  }

  return Buffer.concat(chunks).toString("utf8")
}

export async function loadStructuredJson<T>(source: string): Promise<T> {
  const normalizedSource = source.trim()
  if (!normalizedSource) {
    throw new CliUsageError("Provide --input <file> or --input - for stdin.")
  }

  let raw: string
  if (normalizedSource === "-") {
    raw = await readStdin()
  } else if (normalizedSource.startsWith("{") || normalizedSource.startsWith("[")) {
    raw = normalizedSource
  } else {
    const filePath = normalizedSource.startsWith("@") ? normalizedSource.slice(1) : normalizedSource
    raw = await readFile(filePath, "utf8")
  }

  try {
    return JSON.parse(raw) as T
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new CliUsageError(`Invalid JSON input from ${normalizedSource}: ${message}`)
  }
}

/** The items of a batch: a JSON array, or one JSON value per line (JSON Lines), from a file or `-` for stdin. */
export async function readBatchItems(source: string, max: number): Promise<unknown[]> {
  const raw = (source === "-" ? await readStdin() : await readFile(source, "utf8")).trim()
  const parse = (text: string, where: string): unknown => {
    try {
      return JSON.parse(text)
    } catch (error) {
      throw new CliUsageError(`Invalid JSON ${where}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  let items: unknown[] | undefined
  if (raw.startsWith("[")) {
    // A whole JSON array, unless the file is JSON Lines whose lines are themselves arrays.
    try {
      items = JSON.parse(raw) as unknown[]
    } catch {
      items = undefined
    }
  }

  items ??= raw
    .split("\n")
    .map((line, index) => [line.trim(), index + 1] as const)
    .filter(([line]) => line !== "")
    .map(([line, number]) => parse(line, `on line ${number} of ${source}`))

  if (items.length === 0 || items.length > max) {
    throw new CliUsageError(`A batch takes 1 to ${max} items; ${source} has ${items.length}.`)
  }

  return items
}
