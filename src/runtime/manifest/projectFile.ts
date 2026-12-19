import { realpathSync, statSync } from "node:fs"
import path from "node:path"
import { isMap, isSeq, YAMLSeq, type Document } from "yaml"
import { CliOperationFailedError, CliUsageError } from "../errors"
import { assertNoFindingErrors } from "./findings"
import type { Finding } from "./monospecs"
import { loadYamlFile, quoted, type YamlFile } from "./yamlFile"

export const PROJECT_FILE_RELATIVE_PATH = path.join(".hagicode", "project.yaml")
export const PROJECT_FILE_MAX_BYTES = 64 * 1024
export const MAX_NAME_LENGTH = 200
export const MAX_SKILL_KITS = 20
export const MAX_SKILL_KIT_ID_LENGTH = 128
export const MAX_ICON_BYTES = 10 * 1024 * 1024
export const ICON_EXTENSIONS = [".avif", ".png", ".webp", ".svg"] as const

export type ProjectFileSummary = {
  root: string
  file: string
  exists: boolean
  name?: string
  icon?: string
  skillKits: string[]
  findings: Finding[]
}

export function loadProjectFile(root: string): YamlFile {
  return loadYamlFile(path.join(root, PROJECT_FILE_RELATIVE_PATH), { maxBytes: PROJECT_FILE_MAX_BYTES, label: "project.yaml" })
}

/** Why a name cannot be used, or undefined. */
export function nameProblem(value: string): string | undefined {
  const name = value.trim()
  if (name === "") {
    return "name is empty"
  }
  if (name.length > MAX_NAME_LENGTH) {
    return `name is longer than ${MAX_NAME_LENGTH} characters`
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) {
    return "name contains a control character"
  }
  return undefined
}

/** Why a Skill Kit id cannot be used, or undefined. */
export function skillKitProblem(value: string): string | undefined {
  const id = value.trim()
  if (id === "") {
    return "Skill Kit id is empty"
  }
  if (id.length > MAX_SKILL_KIT_ID_LENGTH) {
    return `Skill Kit id is longer than ${MAX_SKILL_KIT_ID_LENGTH} characters`
  }
  if (/\s/.test(id)) {
    return "Skill Kit id contains whitespace"
  }
  return undefined
}

/** Why an icon path cannot be used, or undefined. The icon is a project-relative image file inside the root. */
export function iconProblem(value: string, root: string): string | undefined {
  const icon = value.trim().replace(/\\/g, "/")
  if (icon === "") {
    return "icon is empty"
  }
  if (path.isAbsolute(icon) || /^[A-Za-z]:\//.test(icon) || icon.includes("\0")) {
    return "icon must be a path relative to the project root"
  }
  if (!(ICON_EXTENSIONS as readonly string[]).includes(path.extname(icon).toLowerCase())) {
    return `icon must be an image file (${ICON_EXTENSIONS.join(", ")})`
  }
  const resolved = path.resolve(root, icon)
  const relative = path.relative(root, resolved)
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
    return "icon leaves the project root"
  }
  try {
    const real = realpathSync(resolved)
    const realRelative = path.relative(realpathSync(root), real)
    if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
      return "icon leaves the project root through a link"
    }
    const stat = statSync(real)
    if (!stat.isFile()) {
      return "icon is not a file"
    }
    if (stat.size > MAX_ICON_BYTES) {
      return `icon is larger than ${MAX_ICON_BYTES} bytes`
    }
  } catch {
    return "icon file was not found inside the project root"
  }
  return undefined
}

function plain(document: Document): Record<string, unknown> | undefined {
  const value = document.toJS() as unknown
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

/** The Kit ids the backend would use: trimmed, usable ones only, deduplicated without regard to case, at most 20. */
export function usableSkillKits(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== "string" || skillKitProblem(item) !== undefined) {
      continue
    }
    const id = item.trim()
    const key = id.toLowerCase()
    if (!seen.has(key) && result.length < MAX_SKILL_KITS) {
      seen.add(key)
      result.push(id)
    }
  }
  return result
}

/** Checks the file. The backend drops a bad value silently; here every dropped value is reported. */
export function validateProjectFile(document: Document, root: string): Finding[] {
  const findings: Finding[] = []
  const error = (where: string, message: string) => findings.push({ level: "error", where, message })
  const data = plain(document)
  if (!data) {
    error("(document)", "the file must be a YAML mapping")
    return findings
  }

  if (data.name !== undefined) {
    const problem = typeof data.name === "string" ? nameProblem(data.name) : "name must be a string"
    if (problem) {
      error("name", problem)
    }
  }
  if (data.icon !== undefined) {
    const problem = typeof data.icon === "string" ? iconProblem(data.icon, root) : "icon must be a string"
    if (problem) {
      error("icon", problem)
    }
  }
  if (data.skillKits !== undefined) {
    const raw = Array.isArray(data.skillKits) ? data.skillKits : typeof data.skillKits === "string" ? [data.skillKits] : undefined
    if (!raw) {
      error("skillKits", "skillKits must be a list of Kit ids (a single string also works)")
    } else {
      const seen = new Set<string>()
      raw.forEach((item, index) => {
        const where = `skillKits[${index}]`
        const problem = typeof item === "string" ? skillKitProblem(item) : "Skill Kit id must be a string"
        if (problem) {
          error(where, problem)
          return
        }
        const key = (item as string).trim().toLowerCase()
        if (seen.has(key)) {
          error(where, `Skill Kit "${(item as string).trim()}" is listed twice (ids are compared without regard to case)`)
        }
        seen.add(key)
      })
      if (raw.length > MAX_SKILL_KITS) {
        error("skillKits", `at most ${MAX_SKILL_KITS} Skill Kits are used; ${raw.length} are listed`)
      }
    }
  }
  return findings
}

export function assertProjectFileValid(document: Document, root: string): Finding[] {
  const findings = validateProjectFile(document, root)
  assertNoFindingErrors(findings, "project.yaml")
  return findings
}

export function summarizeProjectFile(root: string, file: YamlFile): ProjectFileSummary {
  const data = file.exists ? (plain(file.document) ?? {}) : {}
  return {
    root,
    file: path.join(root, PROJECT_FILE_RELATIVE_PATH),
    exists: file.exists,
    name: typeof data.name === "string" && data.name.trim() !== "" ? data.name.trim() : undefined,
    icon: typeof data.icon === "string" && data.icon.trim() !== "" ? data.icon.trim() : undefined,
    skillKits: usableSkillKits(data.skillKits),
    findings: file.exists ? validateProjectFile(file.document, root) : [],
  }
}

export type SetProjectFileInput = {
  name?: string
  clearName?: boolean
  icon?: string
  clearIcon?: boolean
  /** Replaces the whole list. */
  skillKits?: string[]
  addSkillKits?: string[]
  removeSkillKits?: string[]
  clearSkillKits?: boolean
}

/** Applies a change to the document. The caller validates the result before it writes. */
export function applyProjectFileChange(document: Document, input: SetProjectFileInput): void {
  if (document.contents === null || !isMap(document.contents)) {
    document.contents = document.createNode({}) as never
  }
  if (input.name !== undefined) {
    document.set("name", quoted(input.name.trim()))
  } else if (input.clearName) {
    document.delete("name")
  }
  if (input.icon !== undefined) {
    document.set("icon", input.icon.trim().replace(/\\/g, "/"))
  } else if (input.clearIcon) {
    document.delete("icon")
  }

  const current = usableSkillKitsOf(document)
  let next: string[] | undefined
  if (input.clearSkillKits) {
    next = []
  } else if (input.skillKits !== undefined) {
    next = input.skillKits.map((id) => id.trim())
  } else if (input.addSkillKits?.length || input.removeSkillKits?.length) {
    const removals = new Set((input.removeSkillKits ?? []).map((id) => id.trim().toLowerCase()))
    const missing = [...removals].filter((id) => !current.some((kit) => kit.toLowerCase() === id))
    if (missing.length > 0) {
      throw new CliUsageError(`Skill Kit${missing.length > 1 ? "s" : ""} not declared: ${missing.join(", ")}.`)
    }
    next = current.filter((kit) => !removals.has(kit.toLowerCase()))
    for (const id of (input.addSkillKits ?? []).map((value) => value.trim())) {
      if (!next.some((kit) => kit.toLowerCase() === id.toLowerCase())) {
        next.push(id)
      }
    }
  }
  if (next !== undefined) {
    if (next.length === 0) {
      document.delete("skillKits")
    } else {
      const seq = new YAMLSeq()
      for (const id of next) {
        seq.add(id)
      }
      document.set("skillKits", seq)
    }
  }
}

function usableSkillKitsOf(document: Document): string[] {
  const value = document.get("skillKits", true)
  const raw = isSeq(value) ? value.toJSON() : document.get("skillKits")
  return usableSkillKits(raw)
}

export function describeProjectFileFailure(summary: ProjectFileSummary): CliOperationFailedError {
  return new CliOperationFailedError(`${PROJECT_FILE_RELATIVE_PATH} is invalid.`, { details: { findings: summary.findings } })
}
