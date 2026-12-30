import { COMMIT_TYPES } from "./classify"
import type { ChangedFile } from "./git"
import { CliUsageError } from "../../runtime/errors"

/** One commit as the caller wrote it. */
export type CommitInput = {
  files: string[]
  type: string
  scope?: string
  subject: string
  description: string
}

export type PlannedCommit = {
  files: string[]
  /** Every path the commit includes: the files plus the old path of a rename. */
  commitPaths: string[]
  header: string
  description: string
}

/** What a commit may look like. A repository narrows it in `.hagicode/git.yaml`; these are the defaults. */
export type CommitRules = {
  types: readonly string[]
  scope: "required" | "optional" | "none"
  headerMaxLength: number
  descriptionMaxLength: number
}

export const DEFAULT_RULES: CommitRules = { types: COMMIT_TYPES, scope: "optional", headerMaxLength: 72, descriptionMaxLength: 140 }

const length = (value: string) => Array.from(value).length

/** Accepts `{ "commits": [...] }` or a bare array. An empty list is only for a push of earlier commits (`allowEmpty`). */
export function readCommitInputs(raw: unknown, allowEmpty = false): CommitInput[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? (raw as { commits?: unknown }).commits : undefined
  if (!Array.isArray(list) || (list.length === 0 && !allowEmpty)) {
    throw new CliUsageError('The commit plan must be a JSON array, or an object with a non-empty "commits" array.')
  }
  return list as CommitInput[]
}

/**
 * Checks the whole commit plan against the changed files before any Git command changes anything. Every problem is
 * listed, so the caller fixes the plan once.
 */
export function validateCommitInputs(inputs: readonly CommitInput[], changed: readonly ChangedFile[], rules: CommitRules = DEFAULT_RULES): PlannedCommit[] {
  const problems: string[] = []
  const byPath = new Map(changed.map((file) => [file.path, file]))
  const owner = new Map<string, number>()
  const planned: PlannedCommit[] = []

  for (const file of changed) {
    if (file.status === "conflicted") {
      problems.push(`${file.path} has an unresolved conflict. Resolve it before committing.`)
    }
  }

  inputs.forEach((input, index) => {
    const label = `commits[${index}]`
    if (!input || typeof input !== "object") {
      problems.push(`${label} must be an object.`)
      return
    }
    const files = Array.isArray(input.files) ? input.files : []
    if (files.length === 0 || files.some((file) => typeof file !== "string" || !file)) {
      problems.push(`${label}.files must be a non-empty array of paths.`)
    }

    const commitPaths: string[] = []
    for (const file of files) {
      const entry = byPath.get(file)
      if (!entry) {
        problems.push(`${label}: ${file} is not an uncommitted change in this repository.`)
        continue
      }
      if (owner.has(file)) {
        problems.push(`${label}: ${file} is already in commits[${owner.get(file)}].`)
        continue
      }
      owner.set(file, index)
      commitPaths.push(file)
      if (entry.origPath) {
        commitPaths.push(entry.origPath)
      }
    }

    if (!rules.types.includes(input.type)) {
      problems.push(`${label}.type must be one of ${rules.types.join(", ")}.`)
    }
    if (rules.scope === "required" && !input.scope) {
      problems.push(`${label}.scope is required in this repository.`)
    }
    if (rules.scope === "none" && input.scope) {
      problems.push(`${label}.scope must be left out: this repository writes commits without a scope.`)
    }
    if (input.scope !== undefined && !/^[A-Za-z0-9._/-]+$/.test(input.scope)) {
      problems.push(`${label}.scope may hold only letters, digits and . _ / -.`)
    }

    const subject = typeof input.subject === "string" ? input.subject.trim() : ""
    if (!subject) {
      problems.push(`${label}.subject is required.`)
    } else if (/[\r\n]/.test(subject)) {
      problems.push(`${label}.subject must be one line.`)
    } else if (/[.。]$/.test(subject)) {
      problems.push(`${label}.subject must not end with a period.`)
    }
    const header = `${input.type}${input.scope ? `(${input.scope})` : ""}: ${subject}`
    if (subject && length(header) > rules.headerMaxLength) {
      problems.push(`${label}: the header "${header}" is ${length(header)} characters; the limit is ${rules.headerMaxLength}.`)
    }

    const description = typeof input.description === "string" ? input.description.trim() : ""
    if (!description) {
      problems.push(`${label}.description is required: two or three sentences on what changed and why.`)
    } else if (length(description) > rules.descriptionMaxLength) {
      problems.push(`${label}.description is ${length(description)} characters; the limit is ${rules.descriptionMaxLength}.`)
    } else if (/[\r\n]/.test(description) || /^\s*([-*#]|```)/.test(description)) {
      problems.push(`${label}.description must be plain sentences: no line breaks, lists, headings or code blocks.`)
    }

    planned.push({ files: [...files], commitPaths, header, description })
  })

  if (problems.length > 0) {
    throw new CliUsageError(`The commit plan is not valid:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`)
  }
  return planned
}
