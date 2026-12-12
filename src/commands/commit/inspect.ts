import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { classifyPath } from "./classify"
import { matchesAny, type CommitConfig, type RuleSeverity } from "./config"
import { hasHead, runGit, type ChangedFile } from "./git"

export type FindingSeverity = "block" | "warn"

export type Finding = {
  /** `<rule>:<path>`: the name `commit apply --allow` takes. */
  id: string
  rule: string
  severity: FindingSeverity
  path: string
  /** The first line of the added content that matched, when the rule reads content. */
  line?: number
  message: string
}

type RuleSpec = { id: string; severity: FindingSeverity; summary: string }

/** The built-in checks. A repository changes a severity, or switches one off, in `.hagicode/git.yaml`. */
export const RULES: readonly RuleSpec[] = [
  { id: "secret-private-key", severity: "block", summary: "a private key block" },
  { id: "secret-token", severity: "block", summary: "a credential in a known token format" },
  { id: "secret-assignment", severity: "warn", summary: "a secret-looking value assigned to a password, token or key" },
  { id: "env-file", severity: "block", summary: "an environment file that holds values" },
  { id: "conflict-marker", severity: "block", summary: "merge conflict markers" },
  { id: "nested-repository", severity: "block", summary: "a directory that is itself a Git repository" },
  { id: "huge-file", severity: "block", summary: "a file far larger than source files should be" },
  { id: "large-file", severity: "warn", summary: "a large file" },
  { id: "binary-file", severity: "warn", summary: "a binary file that is not a known asset type" },
  { id: "build-output", severity: "warn", summary: "build output, caches or editor state" },
  { id: "local-config", severity: "warn", summary: "a file named as a machine-local setting" },
  { id: "debug-leftover", severity: "warn", summary: "a debugger statement or a focused test" },
  { id: "ignored-tracked", severity: "warn", summary: "a tracked file that .gitignore says to ignore" },
  { id: "mass-deletion", severity: "warn", summary: "many files deleted from one directory" },
  { id: "submodule-pointer", severity: "warn", summary: "a submodule pointer that moves to another commit" },
]
export const RULE_IDS = RULES.map((rule) => rule.id)
export const NEVER_RULE = "never-path"
export const WARN_RULE = "warn-path"

const MAX_CONTENT_BYTES = 2 * 1024 * 1024

const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/
const TOKEN_PATTERNS: RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{22,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\b[sr]k_live_[0-9A-Za-z]{20,}\b/,
  /\bnpm_[A-Za-z0-9]{36}\b/,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}\b/,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/,
]
const ASSIGNMENT = /\b(?:pass(?:word|wd)?|secret|api[_-]?key|access[_-]?key|auth[_-]?token|token|private[_-]?key)\b["']?\s*[:=]\s*["']([^"'\s]{12,})["']/i
const PLACEHOLDER = /^(?:your|my|example|sample|changeme|change-me|dummy|fake|test|xxx|\*+|<|\$\{|\{\{|process\.env|env\.|os\.environ)/i
const CONFLICT_START = /^<{7}(?: |$)/
const CONFLICT_END = /^>{7}(?: |$)/
const DEBUG = /^\s*debugger;?\s*$|\b(?:it|test|describe)\.only\s*\(|\b(?:fit|fdescribe)\s*\(/

const ENV_FILE = /^\.env(?:\..+)?$/i
const ENV_TEMPLATE = /\.(?:example|sample|template|dist|defaults?)$/i
const BUILD_SEGMENTS = new Set(["node_modules", "__pycache__", ".next", ".nuxt", ".turbo", ".cache", "coverage", ".vs", ".idea", ".gradle", "target", ".generated", ".pytest_cache", ".venv"])
const BUILD_FILES = /(?:^|\/)(?:\.DS_Store|Thumbs\.db|npm-debug\.log.*|yarn-error\.log)$|\.(?:log|tmp|swp|pyc|class|obj|pdb)$/i
const LOCAL_CONFIG = /(?:^|\/)[^/]*\.local(?:\.[^/]+)?$/i
const KNOWN_BINARY = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp4|mp3|wav|woff2?|ttf|otf|pdf|wasm|snk|nupkg)$/i

type AddedLine = { line: number; text: string }

/** The added lines of a changed file: the whole file when it is new, otherwise the added side of its diff against HEAD. */
async function readAddedLines(root: string, file: ChangedFile, head: boolean): Promise<AddedLine[] | null> {
  if (file.status === "deleted") {
    return []
  }
  if (file.status === "untracked") {
    const info = await stat(path.join(root, file.path)).catch(() => null)
    if (!info?.isFile() || info.size > MAX_CONTENT_BYTES) {
      return null
    }
    const buffer = await readFile(path.join(root, file.path))
    if (buffer.subarray(0, 8000).includes(0)) {
      return null
    }
    return buffer
      .toString("utf8")
      .split("\n")
      .map((text, index) => ({ line: index + 1, text }))
  }
  const result = await runGit(root, head ? ["diff", "HEAD", "--no-color", "-U0", "--no-renames", "--", file.path] : ["diff", "--cached", "--no-color", "-U0", "--", file.path])
  if (result.code !== 0 || result.stdout.length > MAX_CONTENT_BYTES * 2) {
    return null
  }
  const added: AddedLine[] = []
  let line = 0
  for (const text of result.stdout.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)
    if (hunk) {
      line = Number(hunk[1])
    } else if (text.startsWith("+") && !text.startsWith("+++")) {
      added.push({ line, text: text.slice(1) })
      line += 1
    }
  }
  return added
}

function severityOf(rule: string, fallback: FindingSeverity, config: CommitConfig): RuleSeverity {
  return config.rules[rule] ?? fallback
}

/**
 * Looks at what a change actually holds, not only where it is: credentials and key blocks in the added lines, conflict
 * markers, an environment file with values, a nested repository, a file's size and whether it is binary. Paths alone are
 * a weak signal, so the path rules (build output, machine-local settings) only warn, and the repository's own `never`
 * list is the one place a path blocks. The caller decides what a finding means; this reports it.
 */
export async function inspectFiles(root: string, files: readonly ChangedFile[], config: CommitConfig): Promise<Finding[]> {
  const head = await hasHead(root)
  const findings: Finding[] = []
  const exempt = (filePath: string) => matchesAny(config.allow, filePath)
  const ruleSeverity = (rule: string): RuleSeverity => severityOf(rule, RULES.find((candidate) => candidate.id === rule)!.severity, config)

  // Rules that look at the set of changes, not one file's content.
  const tracked = files.filter((file) => file.status !== "untracked" && !file.path.endsWith("/") && !exempt(file.path))
  if (ruleSeverity("ignored-tracked") !== "off") {
    for (const filePath of await ignoredAmong(
      root,
      tracked.filter((file) => file.status !== "deleted").map((file) => file.path),
    )) {
      findings.push({
        id: `ignored-tracked:${filePath}`,
        rule: "ignored-tracked",
        severity: ruleSeverity("ignored-tracked") as FindingSeverity,
        path: filePath,
        message: `${filePath} is tracked although .gitignore ignores it (it was added with --force); check that this change belongs in the repository.`,
      })
    }
  }
  if (ruleSeverity("submodule-pointer") !== "off") {
    for (const filePath of await submodulesAmong(
      root,
      tracked.map((file) => file.path),
    )) {
      findings.push({
        id: `submodule-pointer:${filePath}`,
        rule: "submodule-pointer",
        severity: ruleSeverity("submodule-pointer") as FindingSeverity,
        path: filePath,
        message: `${filePath} is a submodule; committing it moves the recorded pointer to the commit that is checked out there.`,
      })
    }
  }
  if (ruleSeverity("mass-deletion") !== "off") {
    const perDirectory = new Map<string, number>()
    for (const file of files) {
      if (file.status === "deleted" && !exempt(file.path)) {
        const segments = file.path.split("/")
        const directory = segments.length <= 1 ? "./" : `${segments.slice(0, Math.min(2, segments.length - 1)).join("/")}/`
        perDirectory.set(directory, (perDirectory.get(directory) ?? 0) + 1)
      }
    }
    for (const [directory, count] of perDirectory) {
      if (count >= config.massDeleteCount) {
        findings.push({
          id: `mass-deletion:${directory}`,
          rule: "mass-deletion",
          severity: ruleSeverity("mass-deletion") as FindingSeverity,
          path: directory,
          message: `${count} files are deleted under ${directory}; check that the deletion is intended and not a moved or reverted directory.`,
        })
      }
    }
  }

  for (const file of files) {
    const add = (rule: string, severity: FindingSeverity, message: string, line?: number) => {
      findings.push({ id: `${rule}:${file.path}`, rule, severity, path: file.path, ...(line === undefined ? {} : { line }), message })
    }
    const report = (rule: string, message: string, line?: number) => {
      const spec = RULES.find((candidate) => candidate.id === rule)!
      const severity = severityOf(rule, spec.severity, config)
      if (severity !== "off") {
        add(rule, severity, message, line)
      }
    }

    // Deleting a file the repository never commits is the fix, not the problem.
    if (file.status !== "deleted") {
      if (matchesAny(config.never, file.path)) {
        add(NEVER_RULE, "block", `${file.path} is listed under files.never in ${config.path ?? ".hagicode/git.yaml"}: this repository never commits it.`)
      } else if (matchesAny(config.warn, file.path)) {
        add(WARN_RULE, "warn", `${file.path} is listed under files.warn in ${config.path ?? ".hagicode/git.yaml"}: check that it belongs in this commit.`)
      }
    }
    if (matchesAny(config.allow, file.path) || file.status === "deleted") {
      continue
    }

    const name = file.path.split("/").pop() ?? file.path
    const segments = file.path.split("/")

    if (file.path.endsWith("/")) {
      report("nested-repository", `${file.path} is a directory with its own Git repository; committing it records a pointer, not its files.`)
      continue
    }

    const info = await stat(path.join(root, file.path)).catch(() => null)
    if (info?.isFile()) {
      if (info.size > config.hugeFileBytes) {
        report("huge-file", `${file.path} is ${(info.size / 1048576).toFixed(1)} MiB, over the ${(config.hugeFileBytes / 1048576).toFixed(0)} MiB limit.`)
      } else if (info.size > config.largeFileBytes) {
        report("large-file", `${file.path} is ${(info.size / 1048576).toFixed(1)} MiB.`)
      }
    }

    if (ENV_FILE.test(name) && !ENV_TEMPLATE.test(name)) {
      const text = info?.isFile() && info.size <= MAX_CONTENT_BYTES ? await readFile(path.join(root, file.path), "utf8").catch(() => "") : ""
      const assigned = text.split("\n").findIndex((line) => /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*\S/.test(line) && !line.trimStart().startsWith("#"))
      if (assigned >= 0) {
        report("env-file", `${file.path} holds environment values; they are usually secrets or machine-specific.`, assigned + 1)
      }
    }
    if (segments.some((segment) => BUILD_SEGMENTS.has(segment)) || BUILD_FILES.test(file.path)) {
      report("build-output", `${file.path} looks like build output, a cache or editor state.`)
    }
    if (LOCAL_CONFIG.test(file.path)) {
      report("local-config", `${file.path} is named as a machine-local setting.`)
    }

    const added = await readAddedLines(root, file, head)
    if (added === null) {
      if (info?.isFile() && !KNOWN_BINARY.test(name) && classifyPath(file.path).kind !== "asset") {
        report("binary-file", `${file.path} is binary (or too large to read) and is not a known asset type.`)
      }
      continue
    }

    let conflictStart: number | undefined
    let conflictEnd: number | undefined
    for (const { line, text } of added) {
      if (PRIVATE_KEY.test(text)) {
        report("secret-private-key", `${file.path}:${line} holds a private key block.`, line)
      }
      if (TOKEN_PATTERNS.some((pattern) => pattern.test(text))) {
        report("secret-token", `${file.path}:${line} holds a credential in a known token format.`, line)
      }
      const assignment = ASSIGNMENT.exec(text)
      if (assignment && !PLACEHOLDER.test(assignment[1])) {
        report("secret-assignment", `${file.path}:${line} assigns a secret-looking value to a password, token or key.`, line)
      }
      if (CONFLICT_START.test(text)) {
        conflictStart ??= line
      }
      if (CONFLICT_END.test(text)) {
        conflictEnd ??= line
      }
      if (DEBUG.test(text)) {
        report("debug-leftover", `${file.path}:${line} has a debugger statement or a focused test.`, line)
      }
    }
    if (conflictStart !== undefined && conflictEnd !== undefined) {
      report("conflict-marker", `${file.path}:${conflictStart} holds merge conflict markers.`, conflictStart)
    }
  }

  // One finding per rule and file: the first hit names the line, the rest add nothing the caller can act on.
  const seen = new Set<string>()
  return findings.filter((finding) => (seen.has(finding.id) ? false : (seen.add(finding.id), true)))
}

/** The paths among `paths` that .gitignore ignores although they are tracked. `--no-index` makes git ignore the index for the check. */
async function ignoredAmong(root: string, paths: readonly string[]): Promise<string[]> {
  const ignored: string[] = []
  for (let i = 0; i < paths.length; i += 200) {
    const result = await runGit(root, ["check-ignore", "--no-index", "--", ...paths.slice(i, i + 200)])
    if (result.code === 0) {
      ignored.push(...result.stdout.split("\n").filter(Boolean))
    }
  }
  return ignored
}

/** The paths among `paths` that are submodules (index mode 160000). Only asked when the repository has a `.gitmodules`. */
async function submodulesAmong(root: string, paths: readonly string[]): Promise<string[]> {
  if (
    paths.length === 0 ||
    !(await stat(path.join(root, ".gitmodules"))
      .then((info) => info.isFile())
      .catch(() => false))
  ) {
    return []
  }
  const modules: string[] = []
  for (let i = 0; i < paths.length; i += 200) {
    const result = await runGit(root, ["ls-files", "--stage", "-z", "--", ...paths.slice(i, i + 200)])
    for (const record of result.stdout.split("\0")) {
      const match = /^160000 [0-9a-f]+ \d\t(.+)$/.exec(record)
      if (match) {
        modules.push(match[1])
      }
    }
  }
  return modules
}

export function splitFindings(findings: readonly Finding[], allowed: ReadonlySet<string>): { blocking: Finding[]; warnings: Finding[]; allowed: Finding[] } {
  const blocking: Finding[] = []
  const warnings: Finding[] = []
  const passed: Finding[] = []
  for (const finding of findings) {
    if (finding.severity === "warn") {
      warnings.push(finding)
    } else if (allowed.has(finding.id)) {
      passed.push(finding)
    } else {
      blocking.push(finding)
    }
  }
  return { blocking, warnings, allowed: passed }
}
