import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { parse } from "yaml"
import { looksLikeAvif } from "./skillKitFiles"
import type { Finding } from "./manifest/monospecs"

export const SKILL_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const USER_SKILL_ICON_MAX_BYTES = 128 * 1024
export const SKILL_MD_ADVISED_MAX_LINES = 500

const ICON_EXTENSIONS = ["avif", "webp", "png", "svg", "jpg"] as const

export type SkillFolderSummary = {
  path: string
  slug: string
  name: string | null
  hasDescription: boolean
  icon: string | null
  findings: Finding[]
}

function iconMatchesExtension(extension: string, bytes: Buffer): boolean {
  switch (extension) {
    case "avif":
      return looksLikeAvif(bytes)
    case "webp":
      return bytes.length >= 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP"
    case "png":
      return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    case "jpg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    case "svg":
      return /<svg[\s>]/i.test(bytes.toString("utf8", 0, Math.min(bytes.length, 4096)))
    default:
      return false
  }
}

function readFrontMatter(text: string): { data: Record<string, unknown> | null; error?: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text.replace(/^\uFEFF/, ""))
  if (!match) {
    return { data: null, error: "SKILL.md must start with a YAML front matter block between two --- lines." }
  }
  try {
    const data = parse(match[1])
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { data: null, error: "The front matter must be a YAML mapping with `name` and `description`." }
    }
    return { data: data as Record<string, unknown> }
  } catch (error) {
    return { data: null, error: `The front matter is not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}` }
  }
}

/** Checks one skill folder offline, with the rules the server applies to a user skill (`ready`, `invalid`) plus advice from the skill guide. */
export function checkSkillFolder(folder: string): SkillFolderSummary {
  const findings: Finding[] = []
  const slug = path.basename(folder)
  const summary: SkillFolderSummary = { path: folder, slug, name: null, hasDescription: false, icon: null, findings }
  const error = (where: string, message: string) => findings.push({ level: "error", where, message })
  const warning = (where: string, message: string) => findings.push({ level: "warning", where, message })

  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    error(folder, "The folder does not exist.")
    return summary
  }

  const skillFile = path.join(folder, "SKILL.md")
  if (!existsSync(skillFile) || !statSync(skillFile).isFile()) {
    error("SKILL.md", "The folder has no SKILL.md, so it is not a skill.")
    return summary
  }

  const text = readFileSync(skillFile, "utf8")
  const { data, error: frontMatterError } = readFrontMatter(text)
  if (!data) {
    error("SKILL.md", frontMatterError ?? "The front matter cannot be read.")
  } else {
    const name = typeof data.name === "string" ? data.name.trim() : ""
    const description = typeof data.description === "string" ? data.description.trim() : ""
    summary.name = name || null
    summary.hasDescription = description.length > 0
    if (!name) {
      error("SKILL.md", "The front matter needs a nonblank `name`.")
    } else {
      if (!SKILL_SLUG_PATTERN.test(name)) {
        error("SKILL.md", `\`name\` "${name}" must be lowercase kebab-case (letters, digits and single hyphens).`)
      }
      if (name !== slug) {
        error("SKILL.md", `\`name\` "${name}" must equal the folder name "${slug}"; renaming one without the other makes the skill conflict or lose its enabled state.`)
      }
    }
    if (!description) {
      error("SKILL.md", "The front matter needs a nonblank `description`; it decides when the skill is chosen.")
    }
  }

  const lineCount = text.split(/\r?\n/).length
  if (lineCount > SKILL_MD_ADVISED_MAX_LINES) {
    warning("SKILL.md", `${lineCount} lines; keep SKILL.md short and move long tables and examples into references/ (advised at most ${SKILL_MD_ADVISED_MAX_LINES}).`)
  }

  const icons = readdirSync(folder).filter((entry) => ICON_EXTENSIONS.some((extension) => entry === `icon.${extension}`))
  if (icons.length > 1) {
    warning(icons.join(", "), "More than one icon file; keep one.")
  }
  for (const entry of icons) {
    const iconPath = path.join(folder, entry)
    const info = statSync(iconPath)
    summary.icon ??= entry
    if (info.size > USER_SKILL_ICON_MAX_BYTES) {
      error(entry, `${info.size} bytes; the limit is ${USER_SKILL_ICON_MAX_BYTES} bytes (128 KiB). The server drops a larger picture.`)
      continue
    }
    const extension = entry.slice("icon.".length)
    if (!iconMatchesExtension(extension, readFileSync(iconPath))) {
      error(entry, `The bytes do not match the .${extension} extension. The server drops a picture whose content does not match.`)
    }
  }

  return summary
}
