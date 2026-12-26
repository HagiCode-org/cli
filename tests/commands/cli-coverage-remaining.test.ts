import { describe, expect, it } from "vite-plus/test"
import { vi } from "vite-plus/test"
import { resolveScheduleRange } from "../../src/commands/cadence/schedule"
import { parseSkillKitEntry } from "../../src/commands/project/repository"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

describe("hagi git changed-files", () => {
  it("lists staged and unstaged reasons, renames and JSON", async () => {
    const human = createDependencies()
    expect(await runCli(["node", "hagi", "git", "changed-files", "--project-id", "project-1"], human.dependencies)).toBe(0)
    expect(human.api.getGitChangedFiles).toHaveBeenCalledWith({ projectId: "project-1", repositoryPath: undefined })
    const output = human.stdout.join("")
    expect(output).toContain("Changed files (2 of 2)")
    expect(output).toContain("src/old.ts -> src/new.ts")
    expect(output).toContain("renamed")

    const json = createDependencies()
    expect(await runCli(["node", "hagi", "git", "changed-files", "--project-id", "project-1", "--repository-path", "repos/web", "--json"], json.dependencies)).toBe(0)
    expect(json.api.getGitChangedFiles).toHaveBeenCalledWith({ projectId: "project-1", repositoryPath: "repos/web" })
    expect(JSON.parse(json.stdout.join("")).entries).toHaveLength(2)
  })

  it("exits with 30 and the backend message when the outcome is not OK, and requires a project", async () => {
    const failed = createDependencies({
      getGitChangedFiles: vi.fn().mockResolvedValue({
        outcome: "GIT_CHANGED_FILES_OUTCOME_INVALID_REPOSITORY",
        entries: [],
        totalCount: 0,
        truncated: false,
        limit: 500,
        errorMessage: "Not a Git repository.",
      }),
    })
    expect(await runCli(["node", "hagi", "git", "changed-files", "--project-id", "project-1"], failed.dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(failed.stderr.join("")).toContain("Not a Git repository.")

    const missing = createDependencies()
    expect(await runCli(["node", "hagi", "git", "changed-files"], missing.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(missing.api.getGitChangedFiles).not.toHaveBeenCalled()
  })
})

describe("hagi project repository", () => {
  it("shows the repository with its manifest", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "project", "repository", "get", "--id", "project-1", "--repository", "repos/web"], run.dependencies)).toBe(0)
    expect(run.api.getProjectRepository).toHaveBeenCalledWith("project-1", "repos/web")
    const output = run.stdout.join("")
    expect(output).toContain("repos/web")
    expect(output).toContain("hagicode-extend (workflow=local-hub-source)")

    const own = createDependencies()
    expect(await runCli(["node", "hagi", "project", "repository", "get", "--id", "project-1", "--json"], own.dependencies)).toBe(0)
    expect(own.api.getProjectRepository).toHaveBeenCalledWith("project-1", undefined)
    expect(JSON.parse(own.stdout.join("")).manifest.name).toBe("web")
  })

  it("parses Skill Kit entries", () => {
    expect(parseSkillKitEntry("hagicode-extend:workflow=local-hub-source,a=b")).toEqual({ id: "hagicode-extend", settings: { workflow: "local-hub-source", a: "b" } })
    expect(parseSkillKitEntry("plain")).toEqual({ id: "plain", settings: {} })
    expect(() => parseSkillKitEntry(":workflow=x")).toThrow()
    expect(() => parseSkillKitEntry("kit:novalue")).toThrow()
  })

  it("keeps what is not mentioned when it changes the manifest", async () => {
    const rename = createDependencies()
    expect(await runCli(["node", "hagi", "project", "repository", "manifest", "set", "--id", "project-1", "--repository", "repos/web", "--name", "Web app"], rename.dependencies)).toBe(0)
    expect(rename.api.updateProjectRepositoryManifest).toHaveBeenCalledWith("project-1", "repos/web", {
      name: "Web app",
      icon: "web.avif",
      skillKits: [{ id: "hagicode-extend", settings: { workflow: "local-hub-source" } }],
    })

    const replaceKits = createDependencies()
    expect(await runCli(["node", "hagi", "project", "repository", "manifest", "set", "--id", "project-1", "--skill-kit", "hagicode-extend:workflow=public-source", "--remove-icon"], replaceKits.dependencies)).toBe(0)
    expect(replaceKits.api.updateProjectRepositoryManifest).toHaveBeenCalledWith("project-1", undefined, {
      name: "web",
      skillKits: [{ id: "hagicode-extend", settings: { workflow: "public-source" } }],
    })

    const clearKits = createDependencies()
    expect(await runCli(["node", "hagi", "project", "repository", "manifest", "set", "--id", "project-1", "--no-skill-kits"], clearKits.dependencies)).toBe(0)
    expect(clearKits.api.updateProjectRepositoryManifest).toHaveBeenCalledWith("project-1", undefined, { name: "web", icon: "web.avif", skillKits: [] })
  })

  it("refuses an empty or contradictory change before any call", async () => {
    const run = createDependencies()
    const base = ["node", "hagi", "project", "repository", "manifest", "set", "--id", "project-1"]
    expect(await runCli(base, run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli([...base, "--name", "x", "--remove-name"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli([...base, "--skill-kit", "a", "--no-skill-kits"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli([...base, "--skill-kit", "a", "--skill-kit", "a"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(run.api.getProjectRepository).not.toHaveBeenCalled()
    expect(run.api.updateProjectRepositoryManifest).not.toHaveBeenCalled()
  })
})

describe("hagi project openspec-history", () => {
  it("lists the sources", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "overview", "--id", "project-1"], run.dependencies)).toBe(0)
    expect(run.stdout.join("")).toContain("src-root")
    expect(run.stdout.join("")).toContain("project-root")
  })

  it("lists changes with filters, the only source picked automatically, and a next-page hint", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "changes", "--id", "project-1", "--status", "active", "--query", "thing", "--page-size", "10"], run.dependencies)).toBe(0)
    expect(run.api.listOpenSpecChangeHistory).toHaveBeenCalledWith({ projectId: "project-1", sourceId: "src-root", status: "active", query: "thing", pageSize: 10 })
    expect(run.stdout.join("")).toContain("1 of 7")
    expect(run.stdout.join("")).toContain("--page-token next-1")

    const bad = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "changes", "--id", "project-1", "--status", "done"], bad.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "project", "openspec-history", "changes", "--id", "project-1", "--page-size", "500"], bad.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(bad.api.listOpenSpecChangeHistory).not.toHaveBeenCalled()
  })

  it("needs --source when the project has several, and matches id or display name", async () => {
    const sources = [
      { sourceId: "src-root", displayName: "Mono", kind: "OPEN_SPEC_SOURCE_KIND_PROJECT_ROOT", activeChangeCount: 1, archivedChangeCount: 0, specCount: 1 },
      { sourceId: "src-web", displayName: "web", kind: "OPEN_SPEC_SOURCE_KIND_CHILD_REPOSITORY", activeChangeCount: 0, archivedChangeCount: 0, specCount: 2 },
    ]
    const ambiguous = createDependencies({ getOpenSpecOverview: vi.fn().mockResolvedValue(sources) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "specs", "--id", "project-1"], ambiguous.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(ambiguous.stderr.join("")).toContain("src-web")
    expect(ambiguous.api.listOpenSpecSpecs).not.toHaveBeenCalled()

    const byName = createDependencies({ getOpenSpecOverview: vi.fn().mockResolvedValue(sources) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "specs", "--id", "project-1", "--source", "WEB"], byName.dependencies)).toBe(0)
    expect(byName.api.listOpenSpecSpecs).toHaveBeenCalledWith("project-1", "src-web")

    const unknown = createDependencies({ getOpenSpecOverview: vi.fn().mockResolvedValue(sources) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "specs", "--id", "project-1", "--source", "nope"], unknown.dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)
  })

  it("lists change files and specs", async () => {
    const files = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "change-files", "--id", "project-1", "--change", "add-thing", "--archived", "--folder", "2026-01-01-add-thing", "--json"], files.dependencies)).toBe(0)
    expect(files.api.getOpenSpecChangeFiles).toHaveBeenCalledWith({ projectId: "project-1", sourceId: "src-root", changeName: "add-thing", isArchived: true, folderName: "2026-01-01-add-thing" })
    const change = JSON.parse(files.stdout.join(""))
    expect(change.files[0].relativePath).toBe("proposal.md")
    expect(change.artifacts[0].id).toBe("tasks")
    expect(change.artifactSource).toBe("FILES")
    expect(change.taskProgress.remaining).toBe(2)

    const human = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "change-files", "--id", "project-1", "--change", "add-thing"], human.dependencies)).toBe(0)
    expect(human.stdout.join("")).toContain("Artifacts (1, from FILES)")
    expect(human.stdout.join("")).toContain("Tasks 1/3 done, 2 remaining (from FILES); warnings: zero-tasks")

    const empty = createDependencies({ getOpenSpecChangeFiles: vi.fn().mockResolvedValue({ files: [], artifacts: [], artifactSource: "FILES" }) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "change-files", "--id", "project-1", "--change", "add-thing"], empty.dependencies)).toBe(0)
    expect(empty.stdout.join("")).toBe("The change folder has no files.\n")

    const specs = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "specs", "--id", "project-1"], specs.dependencies)).toBe(0)
    expect(specs.stdout.join("")).toContain("The hagi command")
  })

  it("prints a document, needs --path for a change scope and exits 24 for a missing file", async () => {
    const read = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "active-change", "--name", "add-thing", "--path", "design.md"], read.dependencies)).toBe(0)
    expect(read.api.getOpenSpecDocument).toHaveBeenCalledWith({ projectId: "project-1", sourceId: "src-root", scope: "active-change", name: "add-thing", relativePath: "design.md" })
    expect(read.stdout.join("")).toBe("# Design\n")

    const main = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "main-spec", "--name", "cli"], main.dependencies)).toBe(0)
    expect(main.api.getOpenSpecDocument).toHaveBeenCalledWith({ projectId: "project-1", sourceId: "src-root", scope: "main-spec", name: "cli" })

    const noPath = createDependencies()
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "archived-change", "--name", "x"], noPath.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "other", "--name", "x"], noPath.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(noPath.api.getOpenSpecDocument).not.toHaveBeenCalled()

    const missing = createDependencies({ getOpenSpecDocument: vi.fn().mockResolvedValue({ relativePath: "design.md", exists: false, sizeBytes: 0, text: "" }) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "active-change", "--name", "x", "--path", "design.md"], missing.dependencies)).toBe(EXIT_CODES.HTTP_NOT_FOUND)

    const missingJson = createDependencies({ getOpenSpecDocument: vi.fn().mockResolvedValue({ relativePath: "design.md", exists: false, sizeBytes: 0, text: "" }) })
    expect(await runCli(["node", "hagi", "project", "openspec-history", "doc", "--id", "project-1", "--scope", "active-change", "--name", "x", "--path", "design.md", "--json"], missingJson.dependencies)).toBe(0)
    expect(JSON.parse(missingJson.stdout.join("")).exists).toBe(false)
  })
})

describe("hagi cadence schedule", () => {
  it("projects the schedule with forecasts, dense bands and the cut notice", async () => {
    const run = createDependencies()
    expect(await runCli(["node", "hagi", "cadence", "schedule", "--project-id", "project-1", "--from", "2026-12-21T00:00:00Z", "--to", "2026-12-28T00:00:00Z", "--max-per-trigger", "50"], run.dependencies)).toBe(0)
    expect(run.api.listCadenceSchedule).toHaveBeenCalledWith({
      projectId: "project-1",
      from: "2026-12-21T00:00:00.000Z",
      to: "2026-12-28T00:00:00.000Z",
      maxPerTrigger: 50,
    })
    const output = run.stdout.join("")
    expect(output).toContain("judged at firing: quota")
    expect(output).toContain("blocked by timeWindow")
    expect(output).toContain("Dense interval triggers (1)")
    expect(output).toContain("Cut at --max-per-trigger: night")

    const json = createDependencies()
    expect(await runCli(["node", "hagi", "cadence", "schedule", "--project-id", "project-1", "--json"], json.dependencies)).toBe(0)
    expect(JSON.parse(json.stdout.join("")).bands[0].count).toBe(672)
  })

  it("defaults the range to seven days and refuses bad ranges before any call", async () => {
    const now = new Date("2026-12-20T10:00:00Z")
    expect(resolveScheduleRange({}, now)).toEqual({ from: now, to: new Date("2026-12-27T10:00:00Z") })
    expect(() => resolveScheduleRange({ from: "2026-12-21T00:00:00Z", to: "2026-12-20T00:00:00Z" }, now)).toThrow("later than")
    expect(() => resolveScheduleRange({ from: "2026-01-01T00:00:00Z", to: "2026-03-10T00:00:00Z" }, now)).toThrow("62 days")
    expect(() => resolveScheduleRange({ from: "not a date" }, now)).toThrow("RFC 3339")

    const run = createDependencies()
    const base = ["node", "hagi", "cadence", "schedule", "--project-id", "project-1"]
    expect(await runCli([...base, "--max-per-trigger", "0"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli([...base, "--max-per-trigger", "1001"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli([...base, "--from", "x"], run.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(run.api.listCadenceSchedule).not.toHaveBeenCalled()
  })
})
