import type { ChangedFile } from "./git"

export type FileKind = "code" | "test" | "docs" | "openspec" | "config" | "lockfile" | "ci" | "i18n" | "generated" | "asset"

/** The Conventional Commits types a commit may use. */
export const COMMIT_TYPES = ["feat", "fix", "docs", "style", "refactor", "perf", "test", "build", "ci", "chore", "revert"] as const
export type CommitType = (typeof COMMIT_TYPES)[number]

const LOCKFILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "go.sum",
  "poetry.lock",
  "gemfile.lock",
  "composer.lock",
  "packages.lock.json",
  "uv.lock",
])
const CONFIG_NAMES = new Set([
  "package.json",
  "tsconfig.json",
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
  "dockerfile",
  "makefile",
  "directory.build.props",
  "directory.packages.props",
  "pnpm-workspace.yaml",
  ".npmrc",
  ".nvmrc",
  "buf.yaml",
  "buf.gen.yaml",
])
const ASSET_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".ico", ".mp4", ".mp3", ".woff", ".woff2", ".ttf"])

export type FileClass = { kind: FileKind; suggestedType: CommitType | null }

/** Path-only rules. They suggest a kind and a commit type; deciding what a change means stays with the caller. */
export function classifyPath(filePath: string): FileClass {
  const lower = filePath.toLowerCase()
  const segments = lower.split("/")
  const name = segments[segments.length - 1]
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".")) : ""

  if (LOCKFILES.has(name)) {
    return { kind: "lockfile", suggestedType: "build" }
  }
  if (segments[0] === ".github" || segments[0] === ".gitea" || name === ".gitlab-ci.yml") {
    return { kind: "ci", suggestedType: "ci" }
  }
  if (segments[0] === "openspec") {
    return { kind: "openspec", suggestedType: "docs" }
  }
  if (segments.includes("generated") || segments.includes("dist") || name.endsWith(".g.cs") || name.endsWith(".generated.ts") || name.endsWith("_pb.ts") || name.endsWith(".snap")) {
    return { kind: "generated", suggestedType: null }
  }
  if (ASSET_EXTENSIONS.has(extension)) {
    return { kind: "asset", suggestedType: null }
  }
  if (
    segments.some((segment) => segment === "tests" || segment === "test" || segment === "__tests__" || segment === "spec") ||
    /\.(test|spec)\.[a-z0-9]+$/.test(name) ||
    /_test\.[a-z0-9]+$/.test(name) ||
    /tests?\.cs$/.test(name)
  ) {
    return { kind: "test", suggestedType: "test" }
  }
  if (extension === ".md" || extension === ".mdx" || extension === ".rst" || segments[0] === "docs") {
    return { kind: "docs", suggestedType: "docs" }
  }
  if (segments.some((segment) => segment === "locales" || segment === "i18n" || segment === "lang") || extension === ".po") {
    return { kind: "i18n", suggestedType: null }
  }
  if (
    CONFIG_NAMES.has(name) ||
    /^tsconfig[.\w-]*\.json$/.test(name) ||
    /^\.env(\.|$)/.test(name) ||
    /\.config\.[a-z]+$/.test(name) ||
    (segments.length === 1 && (extension === ".yml" || extension === ".yaml" || extension === ".toml" || extension === ".csproj"))
  ) {
    return { kind: "config", suggestedType: "chore" }
  }
  return { kind: "code", suggestedType: null }
}

/** Kinds whose diff is not worth the tokens: the stat line says all there is to say. */
export function skipsDiff(kind: FileKind): boolean {
  return kind === "lockfile" || kind === "generated" || kind === "asset"
}

export type FileGroup = { id: string; kind: FileKind | "mixed"; suggestedType: CommitType | null; files: string[] }

function stem(filePath: string): string {
  const name = filePath.split("/").pop() ?? filePath
  return name
    .replace(/\.(test|spec)(?=\.)/, "")
    .replace(/_test(?=\.)/, "")
    .replace(/Tests?(?=\.cs$)/, "")
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
}

function moduleKey(filePath: string): string {
  const segments = filePath.split("/")
  return segments.length <= 2 ? segments[0] : segments.slice(0, 2).join("/")
}

/**
 * Groups changed files by the path rules of the Super Commit prompt: configuration, documentation, OpenSpec, lock files,
 * CI and assets each stand alone; code groups by module; a test joins the code file it is named after. This is a starting
 * point, not an answer: the caller merges or splits it by what the changes mean.
 */
export function groupFiles(files: readonly ChangedFile[]): FileGroup[] {
  const groups = new Map<string, FileGroup>()
  const add = (id: string, kind: FileGroup["kind"], suggestedType: CommitType | null, file: string) => {
    const group = groups.get(id) ?? { id, kind, suggestedType, files: [] }
    group.files.push(file)
    groups.set(id, group)
  }

  const paths = files.map((file) => file.path)
  const stemToGroup = new Map<string, string>()
  const classified = paths.map((filePath) => ({ filePath, ...classifyPath(filePath) }))

  for (const entry of classified) {
    if (entry.kind === "code" || entry.kind === "i18n" || entry.kind === "generated") {
      const id = `${entry.kind}:${moduleKey(entry.filePath)}`
      stemToGroup.set(stem(entry.filePath), id)
      add(id, entry.kind, entry.suggestedType, entry.filePath)
    }
  }
  for (const entry of classified) {
    if (entry.kind === "code" || entry.kind === "i18n" || entry.kind === "generated") {
      continue
    }
    if (entry.kind === "test") {
      const owner = stemToGroup.get(stem(entry.filePath))
      if (owner) {
        add(owner, "code", null, entry.filePath)
      } else {
        add(`test:${moduleKey(entry.filePath)}`, "test", "test", entry.filePath)
      }
      continue
    }
    add(entry.kind, entry.kind, entry.suggestedType, entry.filePath)
  }
  return [...groups.values()]
}
