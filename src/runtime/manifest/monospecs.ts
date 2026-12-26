import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { isMap, isSeq, parse, YAMLMap, YAMLSeq, type Document } from "yaml"
import { CliOperationFailedError, CliUsageError } from "../errors"
import { assertNoFindingErrors } from "./findings"
import { loadYamlFile, quoted, type YamlFile } from "./yamlFile"

export const MONOSPECS_RELATIVE_PATH = path.join(".hagicode", "monospecs.yaml")
export const MONOSPECS_LOCAL_RELATIVE_PATH = path.join(".hagicode", "monospecs.local.yaml")
export const MONOSPECS_MAX_BYTES = 1024 * 1024
const MAX_PATH_LENGTH = 256
const SHELL_METACHARACTERS = /[;|&$`()<>\n\r]/

/** The workflow forms the built-in `repo-workflow` skill defines. The label is one of these names and nothing else. */
export const WORKFLOW_FORMS = ["local-hub-source", "local-hub-source-2way", "local-hub-source-fork", "public-source", "readonly-clone", "own-branch", "nested", "unmanaged"] as const

export type FindingLevel = "error" | "warning"
export type Finding = { level: FindingLevel; where: string; message: string }

export type MonoSpecsRepository = {
  path: string
  url: string
  /** The URL a clone uses: the committed `url` after the local override file, when there is one. */
  effectiveUrl: string
  code?: string
  displayName?: string
  icon?: string
  tags: string[]
  workflow?: string
  collapseToMore?: boolean
  optional?: boolean
}

export type MonoSpecsSummary = {
  root: string
  file: string
  exists: boolean
  version?: string
  commitWhenArchive?: boolean
  repositories: MonoSpecsRepository[]
  findings: Finding[]
}

/** Walks up from `start` to the first directory that holds `.hagicode/monospecs.yaml`; falls back to `start` itself. */
export function findMonoSpecsRoot(start: string): string {
  let current = path.resolve(start)
  for (;;) {
    if (existsSync(path.join(current, MONOSPECS_RELATIVE_PATH))) {
      return current
    }
    const parent = path.dirname(current)
    if (parent === current) {
      return path.resolve(start)
    }
    current = parent
  }
}

export function loadMonoSpecs(root: string): YamlFile {
  return loadYamlFile(path.join(root, MONOSPECS_RELATIVE_PATH), { maxBytes: MONOSPECS_MAX_BYTES, label: "monospecs.yaml" })
}

/** Normalizes a repository path the way the backend does: trimmed, forward slashes, no leading `./`, no trailing slash. */
export function normalizeRepositoryPath(value: string): string {
  const normalized = value
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/\/+$/, "")
  if (!normalized || normalized === ".") {
    throw new CliUsageError(`Repository path must name a directory below the project root: "${value}".`)
  }
  return normalized
}

/** Why a repository path cannot be used, or undefined when it is fine. Mirrors the backend's path rules. */
export function repositoryPathProblem(value: string, root: string): string | undefined {
  if (value.trim() === "") {
    return "path is empty"
  }
  if (value.includes("\0")) {
    return "path contains a null byte"
  }
  if (SHELL_METACHARACTERS.test(value)) {
    return "path contains shell metacharacters"
  }
  if (value.length > MAX_PATH_LENGTH) {
    return `path is longer than ${MAX_PATH_LENGTH} characters`
  }
  const normalized = value.trim().replace(/\\/g, "/")
  if (path.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized)) {
    return "path must be relative to the project root"
  }
  const resolved = path.resolve(root, normalized)
  const relative = path.relative(root, resolved)
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
    return "path leaves the project root"
  }
  return undefined
}

function hostOf(url: string): string | undefined {
  const scp = /^[\w.-]+@([^:/]+):/.exec(url)
  if (scp) {
    return scp[1]
  }
  try {
    return new URL(url).hostname
  } catch {
    return undefined
  }
}

function isPrivateHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/^\[|\]$/g, "")
  if (lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".lan") || lower.endsWith(".internal") || lower.endsWith(".home.arpa")) {
    return true
  }
  if (lower.includes(":")) {
    return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")
  }
  const octets = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower)
  if (octets) {
    const [a, b] = [Number(octets[1]), Number(octets[2])]
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  }
  return !lower.includes(".")
}

/** Why a committed clone URL cannot be used, or undefined. A mirror or LAN address belongs in monospecs.local.yaml only. */
export function committedUrlProblem(url: string): string | undefined {
  const trimmed = url.trim()
  if (trimmed === "") {
    return "url is empty"
  }
  if (!/^(https?|ssh|git):\/\//i.test(trimmed) && !/^[\w.-]+@[^:/\s]+:\S+$/.test(trimmed)) {
    return "url must be an http(s), ssh or git URL"
  }
  const host = hostOf(trimmed)
  if (!host) {
    return "url has no host"
  }
  if (isPrivateHost(host)) {
    return `url points at a private or LAN host (${host}); a committed url is the public URL. Put the mirror in ${MONOSPECS_LOCAL_RELATIVE_PATH} (urlPrefixRewrite) instead`
  }
  return undefined
}

/** The repository name a URL ends with, without `.git`. */
export function repositoryNameFromUrl(url: string): string | undefined {
  const trimmed = url.trim().replace(/\/+$/, "").replace(/\.git$/i, "")
  const name = trimmed.split(/[/:]/).at(-1)
  return name && /^[\w.-]+$/.test(name) ? name : undefined
}

type PlainRepository = Record<string, unknown>

function asPlain(document: Document): Record<string, unknown> | undefined {
  const value = document.toJS() as unknown
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined
}

/** Checks the whole document. Errors make a write refuse; warnings are reported only. */
export function validateMonoSpecs(document: Document, root: string): Finding[] {
  const findings: Finding[] = []
  const error = (where: string, message: string) => findings.push({ level: "error", where, message })
  const warning = (where: string, message: string) => findings.push({ level: "warning", where, message })

  const data = asPlain(document)
  if (!data) {
    error("(document)", "the file must be a YAML mapping")
    return findings
  }
  if (textOf(data.version) === undefined) {
    error("version", "version is required and must be a string")
  }
  if (data.commit_when_archive !== undefined && typeof data.commit_when_archive !== "boolean") {
    error("commit_when_archive", "commit_when_archive must be true or false")
  }
  if (!Array.isArray(data.repositories)) {
    error("repositories", "repositories is required and must be a list")
    return findings
  }

  const seenPaths = new Map<string, number>()
  const seenUrls = new Map<string, number>()
  data.repositories.forEach((entry, index) => {
    const where = `repositories[${index}]`
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      error(where, "each repository must be a mapping")
      return
    }
    const repository = entry as PlainRepository
    const repositoryPath = textOf(repository.path)
    const url = textOf(repository.url)

    if (!repositoryPath) {
      error(`${where}.path`, "path is required")
    } else {
      const problem = repositoryPathProblem(repositoryPath, root)
      if (problem) {
        error(`${where}.path`, problem)
      }
      const key = repositoryPath.replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "").toLowerCase()
      const first = seenPaths.get(key)
      if (first !== undefined) {
        error(`${where}.path`, `path "${repositoryPath}" is already used by repositories[${first}]`)
      } else {
        seenPaths.set(key, index)
      }
    }

    if (!url) {
      error(`${where}.url`, "url is required")
    } else {
      // One repository may be checked out several times, each entry on its own branch.
      const branch = textOf(repository.branch)
      const key = JSON.stringify([url.replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase(), branch ?? null])
      const first = seenUrls.get(key)
      if (first !== undefined) {
        error(`${where}.url`, `url "${url}" is already used by repositories[${first}]${branch ? ` on branch "${branch}"` : ""}`)
      } else {
        seenUrls.set(key, index)
      }
      const problem = committedUrlProblem(url)
      if (problem) {
        warning(`${where}.url`, problem)
      }
    }

    if (!textOf(repository.displayName)) {
      warning(`${where}.displayName`, "displayName should be present")
    }
    if (repository.tags !== undefined && !(Array.isArray(repository.tags) && repository.tags.every((tag) => typeof tag === "string"))) {
      error(`${where}.tags`, "tags must be a list of strings")
    }
    if (repository.ui !== undefined) {
      const ui = repository.ui as Record<string, unknown> | null
      if (ui === null || typeof ui !== "object" || Array.isArray(ui)) {
        error(`${where}.ui`, "ui must be a mapping")
      } else if (ui.collapseToMore !== undefined && typeof ui.collapseToMore !== "boolean") {
        error(`${where}.ui.collapseToMore`, "collapseToMore must be true or false")
      }
    }
    if (repository.metadata !== undefined) {
      const metadata = repository.metadata as Record<string, unknown> | null
      if (metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) {
        error(`${where}.metadata`, "metadata must be a mapping")
      } else if (metadata.workflow !== undefined) {
        const workflow = textOf(metadata.workflow)
        if (!workflow) {
          error(`${where}.metadata.workflow`, "workflow must be a non-empty string")
        } else if (!(WORKFLOW_FORMS as readonly string[]).includes(workflow)) {
          warning(`${where}.metadata.workflow`, `workflow "${workflow}" is not one of: ${WORKFLOW_FORMS.join(", ")}`)
        }
      }
    }
  })

  return findings
}

export type LocalOverrides = {
  urlPrefixRewrite?: { from: string; to: string }
  urls: Map<string, string>
  warnings: string[]
}

/** Reads the optional, git-ignored `monospecs.local.yaml`. A problem in it is a warning and has no effect. */
export function readLocalOverrides(root: string): LocalOverrides {
  const overrides: LocalOverrides = { urls: new Map(), warnings: [] }
  const filePath = path.join(root, MONOSPECS_LOCAL_RELATIVE_PATH)
  if (!existsSync(filePath)) {
    return overrides
  }
  try {
    if (statSync(filePath).size > MONOSPECS_MAX_BYTES) {
      overrides.warnings.push("monospecs.local.yaml is too large and is ignored")
      return overrides
    }
    const data = parse(readFileSync(filePath, "utf8")) as Record<string, unknown> | null
    const rewrite = data?.urlPrefixRewrite as Record<string, unknown> | undefined
    if (rewrite !== undefined) {
      if (typeof rewrite?.from === "string" && rewrite.from !== "" && typeof rewrite.to === "string") {
        overrides.urlPrefixRewrite = { from: rewrite.from, to: rewrite.to }
      } else {
        overrides.warnings.push("monospecs.local.yaml: urlPrefixRewrite needs a non-empty string `from` and a string `to`")
      }
    }
    if (Array.isArray(data?.repositories)) {
      for (const entry of data.repositories as Record<string, unknown>[]) {
        const repositoryPath = textOf(entry?.path)
        const url = textOf(entry?.url)
        if (repositoryPath && url) {
          overrides.urls.set(repositoryPath.replace(/\/+$/, ""), url)
        } else {
          overrides.warnings.push("monospecs.local.yaml: a repositories entry needs a non-empty path and url")
        }
      }
    }
  } catch {
    overrides.warnings.push("monospecs.local.yaml is not valid YAML and is ignored")
  }
  return overrides
}

export function effectiveUrl(overrides: LocalOverrides, repositoryPath: string, url: string): string {
  const own = overrides.urls.get(repositoryPath)
  if (own) {
    return own
  }
  const rewrite = overrides.urlPrefixRewrite
  return rewrite && url.startsWith(rewrite.from) ? `${rewrite.to}${url.slice(rewrite.from.length)}` : url
}

export function summarizeMonoSpecs(root: string, file: YamlFile): MonoSpecsSummary {
  const overrides = readLocalOverrides(root)
  const findings = file.exists ? validateMonoSpecs(file.document, root) : [{ level: "error", where: "(file)", message: `${MONOSPECS_RELATIVE_PATH} does not exist; run \`hagi monospecs init\`` } as Finding]
  for (const message of overrides.warnings) {
    findings.push({ level: "warning", where: MONOSPECS_LOCAL_RELATIVE_PATH, message })
  }
  const data = asPlain(file.document) ?? {}
  const repositories: MonoSpecsRepository[] = []
  if (Array.isArray(data.repositories)) {
    for (const entry of data.repositories as PlainRepository[]) {
      const repositoryPath = textOf(entry?.path)
      const url = textOf(entry?.url)
      if (!repositoryPath || !url) {
        continue
      }
      const metadata = (entry.metadata ?? {}) as Record<string, unknown>
      const ui = (entry.ui ?? {}) as Record<string, unknown>
      repositories.push({
        path: repositoryPath,
        url,
        effectiveUrl: effectiveUrl(overrides, repositoryPath, url),
        code: textOf(entry.code),
        displayName: textOf(entry.displayName),
        icon: textOf(entry.icon),
        tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [],
        workflow: textOf(metadata.workflow),
        collapseToMore: typeof ui.collapseToMore === "boolean" ? ui.collapseToMore : undefined,
        optional: typeof entry.optional === "boolean" ? entry.optional : undefined,
      })
    }
  }
  return {
    root,
    file: path.join(root, MONOSPECS_RELATIVE_PATH),
    exists: file.exists,
    version: textOf(data.version),
    commitWhenArchive: typeof data.commit_when_archive === "boolean" ? data.commit_when_archive : undefined,
    repositories,
    findings,
  }
}

export function errorsOf(findings: readonly Finding[]): Finding[] {
  return findings.filter((finding) => finding.level === "error")
}

/** Refuses the change when the edited document would be invalid. Nothing has been written yet when this throws. */
export function assertValid(document: Document, root: string): Finding[] {
  const findings = validateMonoSpecs(document, root)
  assertNoFindingErrors(findings, "monospecs.yaml")
  return findings
}

function repositoriesSeq(document: Document, create = false): YAMLSeq {
  let seq = document.get("repositories", true)
  if (!isSeq(seq)) {
    if (!create) {
      throw new CliOperationFailedError("monospecs.yaml has no repositories list.")
    }
    seq = document.createNode([])
    document.set("repositories", seq)
  }
  return seq as YAMLSeq
}

function entryPath(item: unknown): string | undefined {
  if (!isMap(item)) {
    return undefined
  }
  const value = item.get("path")
  return typeof value === "string" ? value.trim().replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "") : undefined
}

function findEntry(document: Document, repositoryPath: string): { seq: YAMLSeq; index: number; map: YAMLMap } {
  const seq = repositoriesSeq(document)
  const wanted = normalizeRepositoryPath(repositoryPath)
  const index = seq.items.findIndex((item) => entryPath(item) === wanted)
  if (index < 0) {
    throw new CliUsageError(`Repository path ${wanted} is not configured. Run \`hagi monospecs show\` to list the configured paths.`)
  }
  return { seq, index, map: seq.items[index] as YAMLMap }
}

/** Creates the file content of a new, empty configuration. */
export function initMonoSpecsDocument(file: YamlFile): void {
  const map = new YAMLMap()
  map.set("version", quoted("1.0"))
  map.set("commit_when_archive", false)
  const repositories = new YAMLSeq()
  repositories.flow = true
  map.set("repositories", repositories)
  file.document.contents = map
}

/** The `metadata.github` block: what the repository should look like on GitHub. `public` always follows `visibility`. */
export type GithubMetadataInput = {
  visibility?: "public" | "private"
  description?: string
  homepage?: string
  topics?: string[]
}

export function requireVisibility(value: string): "public" | "private" {
  if (value !== "public" && value !== "private") {
    throw new CliUsageError("--github-visibility must be public or private.")
  }
  return value
}

function flowSeq(values: readonly string[]): YAMLSeq {
  const seq = new YAMLSeq()
  seq.flow = true
  for (const value of values) {
    seq.add(value)
  }
  return seq
}

/** Writes the given keys of `metadata.github`; keys not given stay as they are. A new block gets every key the neighbours carry. */
function applyGithubMetadata(entry: YAMLMap, github: GithubMetadataInput): void {
  const metadata = ensureMap(entry, "metadata")
  const existing = metadata.get("github", true)
  const block = ensureMap(metadata, "github")
  const fresh = !isMap(existing)
  if (github.visibility !== undefined) {
    block.set("public", github.visibility === "public")
    block.set("visibility", quoted(github.visibility))
  }
  if (github.description !== undefined || fresh) {
    block.set("description", quoted(github.description ?? ""))
  }
  if (github.homepage !== undefined || fresh) {
    block.set("homepage", quoted(github.homepage ?? ""))
  }
  if (github.topics !== undefined || fresh) {
    block.set("topics", flowSeq(github.topics ?? []))
  }
}

export type AddRepositoryInput = {
  path: string
  url: string
  displayName?: string
  code?: string
  icon?: string
  tags?: string[]
  workflow?: string
  github?: GithubMetadataInput
  collapseToMore?: boolean
}

export function requireWorkflowForm(name: string): string {
  if (!(WORKFLOW_FORMS as readonly string[]).includes(name)) {
    throw new CliUsageError(`Unknown workflow form "${name}": use one of ${WORKFLOW_FORMS.join(", ")}.`)
  }
  return name
}

export function requireCommittedUrl(url: string): string {
  const problem = committedUrlProblem(url)
  if (problem) {
    throw new CliUsageError(`${url}: ${problem}.`)
  }
  return url.trim()
}

export function addRepository(document: Document, root: string, input: AddRepositoryInput): void {
  const seq = repositoriesSeq(document, true)
  const normalizedPath = normalizeRepositoryPath(input.path)
  const pathProblem = repositoryPathProblem(normalizedPath, root)
  if (pathProblem) {
    throw new CliUsageError(`${normalizedPath}: ${pathProblem}.`)
  }
  const url = requireCommittedUrl(input.url)

  const entry = new YAMLMap()
  entry.set("path", quoted(normalizedPath))
  if (input.code) {
    entry.set("code", quoted(input.code))
  }
  entry.set("url", quoted(url))
  entry.set("displayName", quoted(input.displayName ?? repositoryNameFromUrl(url) ?? path.posix.basename(normalizedPath)))
  if (input.icon) {
    entry.set("icon", quoted(input.icon))
  }
  entry.set("tags", flowSeq(input.tags ?? []))
  if (input.workflow) {
    ensureMap(entry, "metadata").set("workflow", quoted(requireWorkflowForm(input.workflow)))
  }
  if (input.github) {
    applyGithubMetadata(entry, input.github)
  }
  if (input.collapseToMore !== undefined) {
    ensureMap(entry, "ui").set("collapseToMore", input.collapseToMore)
  }

  // Entries of the project's files are separated by a blank line; a new one follows the same rule.
  entry.spaceBefore = seq.items.length > 0 && isMap(seq.items.at(-1)) && (seq.items.at(-1) as YAMLMap).spaceBefore === true
  seq.flow = false
  seq.add(entry)
}

export function removeRepository(document: Document, repositoryPath: string): void {
  const { seq, index } = findEntry(document, repositoryPath)
  seq.items.splice(index, 1)
}

function ensureMap(parent: YAMLMap, key: string): YAMLMap {
  const existing = parent.get(key, true)
  if (isMap(existing)) {
    return existing
  }
  const created = new YAMLMap()
  parent.set(key, created)
  return created
}

export type SetRepositoryInput = {
  github?: GithubMetadataInput
  url?: string
  displayName?: string
  code?: string
  icon?: string
  tags?: string[]
  workflow?: string
  clearWorkflow?: boolean
  collapseToMore?: boolean
  optional?: boolean
}

export function setRepository(document: Document, repositoryPath: string, input: SetRepositoryInput): void {
  const { map } = findEntry(document, repositoryPath)
  if (input.url !== undefined) {
    map.set("url", quoted(requireCommittedUrl(input.url)))
  }
  if (input.displayName !== undefined) {
    map.set("displayName", quoted(input.displayName))
  }
  if (input.code !== undefined) {
    map.set("code", quoted(input.code))
  }
  if (input.icon !== undefined) {
    map.set("icon", quoted(input.icon))
  }
  if (input.tags !== undefined) {
    map.set("tags", flowSeq(input.tags))
  }
  if (input.optional !== undefined) {
    map.set("optional", input.optional)
  }
  if (input.workflow !== undefined) {
    ensureMap(map, "metadata").set("workflow", quoted(requireWorkflowForm(input.workflow)))
  } else if (input.clearWorkflow) {
    const metadata = map.get("metadata", true)
    if (isMap(metadata)) {
      metadata.delete("workflow")
    }
  }
  if (input.github !== undefined) {
    applyGithubMetadata(map, input.github)
  }
  if (input.collapseToMore !== undefined) {
    ensureMap(map, "ui").set("collapseToMore", input.collapseToMore)
  }
}

/** Moves the listed repositories to the front, in the listed order. Every other repository keeps its relative order. */
export function reorderRepositories(document: Document, paths: readonly string[]): void {
  const seq = repositoriesSeq(document)
  const wanted = paths.map(normalizeRepositoryPath)
  const duplicate = wanted.find((value, index) => wanted.indexOf(value) !== index)
  if (duplicate) {
    throw new CliUsageError(`Repository path ${duplicate} is listed twice.`)
  }
  const unknown = wanted.filter((value) => !seq.items.some((item) => entryPath(item) === value))
  if (unknown.length > 0) {
    throw new CliUsageError(`Repository path${unknown.length > 1 ? "s" : ""} not configured: ${unknown.join(", ")}.`)
  }

  const separated = seq.items.length > 1 && isMap(seq.items[1]) && (seq.items[1] as YAMLMap).spaceBefore === true
  const front = wanted.map((value) => seq.items.find((item) => entryPath(item) === value) as YAMLMap)
  const rest = seq.items.filter((item) => !front.includes(item as YAMLMap))
  seq.items = [...front, ...rest]
  seq.items.forEach((item, index) => {
    if (isMap(item)) {
      item.spaceBefore = index > 0 && separated
    }
  })
}

export function setConfig(document: Document, input: { version?: string; commitWhenArchive?: boolean }): void {
  if (input.version !== undefined) {
    document.set("version", quoted(input.version))
  }
  if (input.commitWhenArchive !== undefined) {
    document.set("commit_when_archive", input.commitWhenArchive)
  }
}
