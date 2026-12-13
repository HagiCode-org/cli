import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

describe("CLI Batch 3 completion commands", () => {
  it("supports project paths, standard-words, and prompt library/global commands", async () => {
    const { dependencies, api } = createDependencies({
      getProjectTextFiles: vi.fn().mockResolvedValue({ path: "", entries: [{ name: "a.md", relativePath: "a.md", kind: "file" }] }),
      listGlobalPrompts: vi.fn().mockResolvedValue([{ id: "p1", scenario: "chat", locale: "en-US", version: "1.0.0" }]),
    })

    expect(await runCli(["node", "hagi", "project", "paths", "--json"], dependencies)).toBe(0)
    expect(api.getPathReferenceCandidates).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "project", "standard-words", "get", "--project-id", "p1", "--refresh"], dependencies)).toBe(0)
    expect(api.getProjectStandardWords).toHaveBeenCalledWith("p1", true)

    expect(await runCli(["node", "hagi", "project", "standard-words", "manage", "--project-id", "p1"], dependencies)).toBe(0)
    expect(api.getProjectStandardWordsManagement).toHaveBeenCalledWith("p1")

    expect(
      await runCli(
        ["node", "hagi", "project", "standard-words", "save", "--project-id", "p1", "--from", '{"schemaVersion":"1","groups":[]}'],
        dependencies,
      ),
    ).toBe(0)
    expect(api.saveProjectStandardWordsManagement).toHaveBeenCalledWith("p1", { schemaVersion: "1", groups: [] })

    expect(await runCli(["node", "hagi", "project", "prompt", "files", "--project-id", "p1", "--path", "docs"], dependencies)).toBe(0)
    expect(api.getProjectTextFiles).toHaveBeenCalledWith("p1", "docs")

    expect(await runCli(["node", "hagi", "project", "prompt", "library", "--project-id", "p1"], dependencies)).toBe(0)
    expect(api.getPromptLibrary).toHaveBeenCalledWith("p1")

    expect(
      await runCli(
        ["node", "hagi", "project", "prompt", "save", "--project-id", "p1", "--file", "review.md", "--body", "Hello"],
        dependencies,
      ),
    ).toBe(0)
    expect(api.saveProjectPrompt).toHaveBeenCalledWith("p1", "review.md", { frontMatter: "", body: "Hello", expectedHash: undefined })

    expect(await runCli(["node", "hagi", "project", "prompt", "delete", "--project-id", "p1", "--file", "review.md"], dependencies)).toBe(0)
    expect(api.deleteProjectPrompt).toHaveBeenCalledWith("p1", "review.md", undefined)

    expect(
      await runCli(
        ["node", "hagi", "project", "prompt", "collections", "--project-id", "p1", "--from", '{"collections":[]}'],
        dependencies,
      ),
    ).toBe(0)
    expect(api.saveProjectPromptCollections).toHaveBeenCalledWith("p1", { collections: [] })

    expect(await runCli(["node", "hagi", "project", "prompt", "sync", "--project-id", "p1"], dependencies)).toBe(0)
    expect(api.syncProjectPromptLibrary).toHaveBeenCalledWith("p1")

    expect(await runCli(["node", "hagi", "project", "prompt", "global", "--tag", "coding"], dependencies)).toBe(0)
    expect(api.listGlobalPrompts).toHaveBeenCalledWith("coding")

    expect(await runCli(["node", "hagi", "project", "prompt", "refresh-images", "--json"], dependencies)).toBe(0)
    expect(api.refreshPromptImages).toHaveBeenCalledWith({})
  })

  it("supports saga remote commands, proposal rename/scope-suggest, and usage timeline", async () => {
    const { dependencies, api } = createDependencies({
      listRemoteSagas: vi.fn().mockResolvedValue({ sagas: [{ projectId: "p1", sagaId: "s1", state: "running", revision: 2 }] }),
    })

    expect(await runCli(["node", "hagi", "saga", "remote", "list", "--project-id", "p1"], dependencies)).toBe(0)
    expect(api.listRemoteSagas).toHaveBeenCalledWith("p1")

    expect(await runCli(["node", "hagi", "saga", "remote", "summary", "--project-id", "p1", "--saga-id", "s1"], dependencies)).toBe(0)
    expect(api.getRemoteSagaSummary).toHaveBeenCalledWith("p1", "s1")

    expect(await runCli(["node", "hagi", "saga", "remote", "file", "--project-id", "p1", "--saga-id", "s1", "--kind", "goal"], dependencies)).toBe(0)
    expect(api.getRemoteSagaFile).toHaveBeenCalledWith("p1", "s1", "goal")

    expect(await runCli(["node", "hagi", "proposal", "rename", "--session-id", "sess-1", "--name", "new-change"], dependencies)).toBe(0)
    expect(api.correctProposalName).toHaveBeenCalledWith("sess-1", "new-change", "cli")

    expect(
      await runCli(
        ["node", "hagi", "proposal", "scope-suggest", "--from", '{"requestText":"fix ui","projectId":"p1","candidates":[]}'],
        dependencies,
      ),
    ).toBe(0)
    expect(api.suggestScopeSelection).toHaveBeenCalledWith({ requestText: "fix ui", projectId: "p1", candidates: [] })

    expect(await runCli(["node", "hagi", "usage", "timeline", "--project-id", "p1", "--page-size", "20"], dependencies)).toBe(0)
    expect(api.getHistoricalTimeline).toHaveBeenCalledWith({ projectId: "p1", pageSize: 20 })

    expect(await runCli(["node", "hagi", "usage", "timeline-samples", "--json"], dependencies)).toBe(0)
    expect(api.getHistoricalTimelineSamples).toHaveBeenCalledTimes(1)
  })

  it("supports hagitask sources, hagitask gallery, and skills preset commands", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "hagitask", "source", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hagitask", "source", "add", "--path", "/tasks", "--name", "Local"], dependencies)).toBe(0)
    expect(api.addHagiTaskSource).toHaveBeenCalledWith("/tasks", "Local")

    expect(await runCli(["node", "hagi", "hagitask", "source", "enable", "--id", "src-1"], dependencies)).toBe(0)
    expect(api.setHagiTaskSourceEnabled).toHaveBeenCalledWith("src-1", true)

    expect(await runCli(["node", "hagi", "hagitask", "source", "disable", "--id", "src-1"], dependencies)).toBe(0)
    expect(api.setHagiTaskSourceEnabled).toHaveBeenCalledWith("src-1", false)

    expect(await runCli(["node", "hagi", "hagitask", "source", "remove", "--id", "src-1"], dependencies)).toBe(0)
    expect(api.removeHagiTaskSource).toHaveBeenCalledWith("src-1")

    expect(await runCli(["node", "hagi", "hagitask", "source", "refresh"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hagitask", "source", "reorder", "--source-id", "s1", "--source-id", "s2"], dependencies)).toBe(0)
    expect(api.updateHagiTaskSourceOrder).toHaveBeenCalledWith(["s1", "s2"])

    expect(await runCli(["node", "hagi", "hagitask", "gallery", "index", "--refresh"], dependencies)).toBe(0)
    expect(api.getCommunityGalleryIndex).toHaveBeenCalledWith(true)

    expect(await runCli(["node", "hagi", "hagitask", "gallery", "get", "--task-id", "t1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hagitask", "gallery", "install", "--task-id", "t1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hagitask", "gallery", "upgrade", "--task-id", "t1"], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "skills", "preset", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "skills", "preset", "install", "--from", '{"archiveBase64":"AAAA"}'], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "skills", "preset", "enable", "--id", "preset-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "skills", "preset", "disable", "--id", "preset-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "skills", "preset", "uninstall", "--id", "preset-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "skills", "preset", "refresh"], dependencies)).toBe(0)
  })

  it("supports hero achievements and templates", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "hero", "achievements", "daily"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "achievements", "global"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "achievements", "points"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "achievements", "ingest", "--from", '{"viewerId":"v1","sourceAction":"run"}'], dependencies)).toBe(0)
    expect(api.ingestAchievementEvent).toHaveBeenCalledWith({ viewerId: "v1", sourceAction: "run" })

    expect(await runCli(["node", "hagi", "hero", "template", "agent-manifest"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "template", "agent-types", "--type", "coder", "--locale", "zh-CN"], dependencies)).toBe(0)
    expect(api.getAgentTemplateTypeIndex).toHaveBeenCalledWith("coder", "zh-CN")

    expect(await runCli(["node", "hagi", "hero", "template", "agent", "--type", "coder", "--file", "architect.md"], dependencies)).toBe(0)
    expect(api.getAgentTemplateDetail).toHaveBeenCalledWith("coder", "architect.md")

    expect(await runCli(["node", "hagi", "hero", "template", "character-manifest"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "template", "character", "--file", "hero.json"], dependencies)).toBe(0)
  })

  it("supports config and system time, github-auth, diagnostics, and app management", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "config", "frontend", "get"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "frontend", "set", "--from", '{"theme":"light"}'], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "frontend", "reset-notifications"], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "config", "phrases", "get"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "phrases", "set", "--from", '{"schemaVersion":"1","categories":[]}'], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "config", "favorite", "list", "--catalog-id", "cat1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "favorite", "get", "--id", "f1", "--catalog-id", "cat1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "favorite", "create", "--from", '{"catalogId":"cat1","name":"Fav","payload":{}}'], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "favorite", "update", "--id", "f1", "--catalog-id", "cat1", "--from", '{"name":"F2","payload":{}}'], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "favorite", "delete", "--id", "f1", "--catalog-id", "cat1"], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "config", "quick-action", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "quick-action", "run", "--from", '{"command":"git status","projectId":"p1","correlationId":"c1"}'], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "system", "time", "--json"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "github-auth"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "github-auth", "--include-token"], dependencies)).toBe(0)
    expect(api.getGitHubAuthToken).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "diagnostics", "counters"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "diagnostics", "concurrency"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "diagnostics", "limit"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "diagnostics", "overclock"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "diagnostics", "dlc-get", "--dlc-id", "dlc-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "diagnostics", "dlc-set", "--dlc-id", "dlc-1", "--disabled", "true"], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "system", "app", "db-info"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "images"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "messages"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "saves"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "activate-save", "--save-id", "save1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "clean-archived"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "reset", "--confirm", "WRONG"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.resetSystem).not.toHaveBeenCalled()
    expect(await runCli(["node", "hagi", "system", "app", "reset", "--confirm", "RESET"], dependencies)).toBe(0)
    expect(api.resetSystem).toHaveBeenCalledWith("RESET")
  })
})
