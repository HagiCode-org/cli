import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { Document, parseDocument, Scalar } from "yaml"
import { CliOperationFailedError } from "../errors"

/**
 * A YAML file edited in place. The document keeps comments, key order and quoting, so a change touches only what it names.
 * Trailing comment lines (for example a commented-out repository entry at the end of `monospecs.yaml`) are kept as raw text,
 * because the YAML library re-indents them when it prints.
 */
export type YamlFile = {
  /** Absolute path of the file. */
  filePath: string
  exists: boolean
  document: Document
  /** Blank lines before the first line of the file, copied back unchanged. */
  lead: string
  /** Comment and blank lines after the last content line, copied back unchanged. */
  tail: string
  indentSeq: boolean
  crlf: boolean
}

const TRAILING_COMMENT_LINE = /^[ \t]*(#.*)?$/

/** Splits the text into the content part and the raw comment or blank lines that close the file. */
export function splitTrailingComments(text: string): { head: string; tail: string } {
  const lines = text.split("\n")
  let end = lines.length
  while (end > 0 && TRAILING_COMMENT_LINE.test(lines[end - 1]!.replace(/\r$/, ""))) {
    end -= 1
  }
  // A final empty element only means the file ends with a newline; it belongs to the content part.
  if (end === 0) {
    return { head: "", tail: text }
  }
  const head = `${lines.slice(0, end).join("\n")}\n`
  const rest = lines.slice(end).join("\n")
  return { head, tail: rest === "" ? "" : rest }
}

export function isYamlFileTooLarge(filePath: string, maxBytes: number): boolean {
  try {
    return statSync(filePath).size > maxBytes
  } catch {
    return false
  }
}

/** Reads and parses a YAML file. A missing file gives an empty document. A file that does not parse is an operation failure. */
export function loadYamlFile(filePath: string, options: { maxBytes: number; label: string }): YamlFile {
  let text: string
  try {
    if (statSync(filePath).size > options.maxBytes) {
      throw new CliOperationFailedError(`${options.label} is larger than ${options.maxBytes} bytes: ${filePath}`)
    }
    text = readFileSync(filePath, "utf8")
  } catch (error) {
    if (error instanceof CliOperationFailedError) {
      throw error
    }
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { filePath, exists: false, document: new Document({}), lead: "", tail: "", indentSeq: true, crlf: false }
    }
    throw new CliOperationFailedError(`Cannot read ${options.label} at ${filePath}: ${error instanceof Error ? error.message : String(error)}`)
  }

  const crlf = text.includes("\r\n")
  const normalized = crlf ? text.replace(/\r\n/g, "\n") : text
  const lead = /^(?:[ \t]*\n)+/.exec(normalized)?.[0] ?? ""
  const { head, tail } = splitTrailingComments(normalized.slice(lead.length))
  const document = parseDocument(head)
  if (document.errors.length > 0) {
    const reasons = document.errors.map((error) => error.message.split("\n")[0]).join("; ")
    throw new CliOperationFailedError(`${options.label} is not valid YAML (${filePath}): ${reasons}`, {
      details: { errors: document.errors.map((error) => error.message) },
    })
  }

  // `repositories:` followed by `- item` at the same indent is the style of the project's own files; keep it.
  const indentSeq = !/^[A-Za-z_][\w-]*:[ \t]*\n-[ \t]/m.test(head)
  return { filePath, exists: true, document, lead, tail, indentSeq, crlf }
}

export function stringifyYamlFile(file: YamlFile): string {
  const body = file.document.toString({ lineWidth: 0, indentSeq: file.indentSeq })
  const closed = file.tail === "" ? body : `${body.endsWith("\n") ? body : `${body}\n`}${file.tail}`
  const text = `${file.lead}${closed}`
  return file.crlf ? text.replace(/\n/g, "\r\n") : text
}

/** Writes through a temporary file in the same directory, so a failed write never leaves a half-written file. */
export function writeYamlFile(file: YamlFile): void {
  mkdirSync(path.dirname(file.filePath), { recursive: true })
  const temporary = `${file.filePath}.${process.pid}.tmp`
  try {
    writeFileSync(temporary, stringifyYamlFile(file), "utf8")
    renameSync(temporary, file.filePath)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw new CliOperationFailedError(`Cannot write ${file.filePath}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** A double-quoted string scalar, the style the project's files use for text values. */
export function quoted(value: string): Scalar<string> {
  const scalar = new Scalar(value)
  scalar.type = "QUOTE_DOUBLE"
  return scalar
}
