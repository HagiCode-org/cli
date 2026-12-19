import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

describe("CLI Batch 2 completion commands", () => {
  it("supports project extras: validate-path, validate-branch, scan-repos, vaults, git-watch, openspec", async () => {
    const { dependencies, api, stdout } = createDependencies({
      scanGitRepositories: vi.fn().mockResolvedValue([{ name: "web", path: "/repos/web", branch: "main" }]),
      getProjectVaults: vi.fn().mockResolvedValue([{ id: "v-1", name: "Main", description: "Primary" }]),
      listOpenSpecChanges: vi.fn().mockResolvedValue({ changes: [{ name: "add-x", title: "Add X", status: "Active" }] }),
    })

    expect(await runCli(["node", "hagi", "project", "validate-path", "--path", "/workspace/repo", "--json"], dependencies)).toBe(0)
    expect(api.validateProjectPath).toHaveBeenCalledWith("/workspace/repo")

    expect(await runCli(["node", "hagi", "project", "validate-branch", "--project-id", "proj-1", "--branch", "feat/x", "--json"], dependencies)).toBe(0)
    expect(api.validateProjectBranch).toHaveBeenCalledWith("proj-1", "feat/x", undefined)

    expect(await runCli(["node", "hagi", "project", "scan-repos", "--root-path", "/repos", "--max-depth", "2", "--include-hidden"], dependencies)).toBe(0)
    expect(api.scanGitRepositories).toHaveBeenCalledWith("/repos", 2, false)
    expect(stdout.join("")).toContain("/repos/web")

    expect(await runCli(["node", "hagi", "project", "vaults", "--project-id", "proj-1"], dependencies)).toBe(0)
    expect(api.getProjectVaults).toHaveBeenCalledWith("proj-1")

    const beforeGitWatch = stdout.length
    expect(await runCli(["node", "hagi", "project", "git-watch", "--project-id", "proj-1", "--json"], dependencies)).toBe(0)
    expect(api.getProjectGitWatchStatus).toHaveBeenCalledWith("proj-1")
    const gitWatch = JSON.parse(stdout.slice(beforeGitWatch).join(""))
    expect(gitWatch).toEqual({ monitoredRepositories: ["/repos/web"], repositoryCount: 1, gitAutoRefreshEnabled: true })
    expect(gitWatch).not.toHaveProperty("maxMonitoredRepositories")

    expect(await runCli(["node", "hagi", "project", "openspec", "--project-id", "proj-1"], dependencies)).toBe(0)
    expect(api.listOpenSpecChanges).toHaveBeenCalledWith({ projectId: "proj-1", projectPath: undefined })
  })

  it("supports proposal unlinked count and session switch-agent", async () => {
    const { dependencies, api, stdout } = createDependencies({
      countUnlinkedOpenSpecChanges: vi.fn().mockResolvedValue(4),
    })

    expect(await runCli(["node", "hagi", "proposal", "unlinked", "count", "--project-id", "proj-1", "--json"], dependencies)).toBe(0)
    expect(api.countUnlinkedOpenSpecChanges).toHaveBeenCalledWith("proj-1")
    expect(JSON.parse(stdout[0])).toEqual({ projectId: "proj-1", count: 4 })

    expect(await runCli(["node", "hagi", "chat", "switch-agent", "--session-id", "sess-1", "--hero-id", "hero-2"], dependencies)).toBe(0)
    expect(api.switchStoppedSessionAgent).toHaveBeenCalledWith("sess-1", "hero-2")
  })

  it("supports usage history, hourly, rates, battle-report, and extreme sub-sessions", async () => {
    const { dependencies, api, stdout } = createDependencies({
      getTokenMonitorHistory: vi.fn().mockResolvedValue({ samples: [{ observedAtUtc: "2026-12-13T00:00:00Z", source: "claude", status: "Ready", totalTokens: 1200, costUsd: 0.12 }], nextPageToken: "next-2" }),
      getTokenMonitorHourlyUsage: vi.fn().mockResolvedValue([{ hourStartUtc: "2026-12-13T01:00:00Z", tokens: 500, costUsd: 0.05, estimated: false }]),
    })

    expect(await runCli(["node", "hagi", "usage", "history", "--from", "2026-12-10T00:00:00Z", "--to", "2026-12-13T00:00:00Z", "--page-size", "10"], dependencies)).toBe(0)
    expect(api.getTokenMonitorHistory).toHaveBeenCalledWith({ from: "2026-12-10T00:00:00.000Z", to: "2026-12-13T00:00:00.000Z", pageSize: 10, pageToken: undefined })
    expect(stdout.join("")).toContain("nextPageToken: next-2")

    expect(await runCli(["node", "hagi", "usage", "hourly", "--json"], dependencies)).toBe(0)
    expect(api.getTokenMonitorHourlyUsage).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "usage", "rates"], dependencies)).toBe(0)
    expect(api.getTokenMonitorTimeOfDayRates).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "usage", "battle-report", "--date", "2026-12-13"], dependencies)).toBe(0)
    expect(api.getHeroBattleReport).toHaveBeenCalledWith("2026-12-13")

    expect(await runCli(["node", "hagi", "usage", "extreme", "list", "--provider-id", "claude"], dependencies)).toBe(0)
    expect(api.listExtremeModeSubSessions).toHaveBeenCalledWith("claude")

    expect(await runCli(["node", "hagi", "usage", "extreme", "stop", "--provider-id", "claude-code", "--json"], dependencies)).toBe(0)
    expect(api.stopExtremeModeSubSessions).toHaveBeenCalledWith("claude-code")
  })

  it("supports git config, status, branch, remotes, stage/unstage, commit, and single/batch sync", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "git", "config", "get", "--json"], dependencies)).toBe(0)
    expect(api.getGitConfig).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "git", "config", "set", "--from", '{"aiCommit":{"enabled":true}}', "--json"], dependencies)).toBe(0)
    expect(api.updateGitConfig).toHaveBeenCalledWith({ aiCommit: { enabled: true } })

    expect(await runCli(["node", "hagi", "git", "status", "--project-id", "proj-1", "--force-refresh"], dependencies)).toBe(0)
    expect(api.getGitStatus).toHaveBeenCalledWith({ projectId: "proj-1", repositoryPath: undefined, forceRefresh: true })

    expect(await runCli(["node", "hagi", "git", "branch", "--project-id", "proj-1"], dependencies)).toBe(0)
    expect(api.getGitBranch).toHaveBeenCalledWith("proj-1")

    expect(await runCli(["node", "hagi", "git", "remotes", "--json"], dependencies)).toBe(0)
    expect(api.getRecentChangedRemotes).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "git", "stage", "--repository-path", "/repo", "--file", "a.ts"], dependencies)).toBe(0)
    expect(api.stageGitFile).toHaveBeenCalledWith({ projectId: undefined, repositoryPath: "/repo", filePath: "a.ts" })

    expect(await runCli(["node", "hagi", "git", "unstage", "--repository-path", "/repo", "--all"], dependencies)).toBe(0)
    expect(api.unstageAllGitFiles).toHaveBeenCalledWith({ projectId: undefined, repositoryPath: "/repo" })

    expect(await runCli(["node", "hagi", "git", "commit", "--repository-path", "/repo", "--message", "feat: sync", "--skip-ci"], dependencies)).toBe(0)
    expect(api.commitGit).toHaveBeenCalledWith({ projectId: undefined, repositoryPath: "/repo", message: "feat: sync", skipCi: true })

    expect(await runCli(["node", "hagi", "git", "push", "--project-id", "proj-1", "--repo", "/r1", "--repo", "/r2", "--json"], dependencies)).toBe(0)
    expect(api.pushGitBatch).toHaveBeenCalledWith({ projectId: "proj-1", repositoryPaths: ["/r1", "/r2"] })

    expect(await runCli(["node", "hagi", "git", "pull", "--repository-path", "/repo"], dependencies)).toBe(0)
    expect(api.pullGit).toHaveBeenCalledWith({ projectId: undefined, repositoryPath: "/repo" })

    expect(await runCli(["node", "hagi", "git", "rebase", "--project-id", "proj-1"], dependencies)).toBe(0)
    expect(api.rebaseGit).toHaveBeenCalledWith({ projectId: "proj-1", repositoryPath: undefined })
  })

  it("rejects conflicting git flags with exit code 2", async () => {
    const { dependencies } = createDependencies()
    expect(await runCli(["node", "hagi", "git", "stage", "--project-id", "p1", "--file", "a.ts", "--all"], dependencies)).toBe(EXIT_CODES.USAGE)
    expect(await runCli(["node", "hagi", "git", "push", "--repository-path", "/r1", "--repo", "/r2"], dependencies)).toBe(EXIT_CODES.USAGE)
  })

  it("supports magpie configuration, connection test, status, catalog, and refresh", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "magpie", "config", "get", "--json"], dependencies)).toBe(0)
    expect(api.getMagpieConfiguration).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "magpie", "config", "save", "--from", '{"enabled":true}', "--json"], dependencies)).toBe(0)
    expect(api.saveMagpieConfiguration).toHaveBeenCalledWith({ enabled: true })

    expect(await runCli(["node", "hagi", "magpie", "test"], dependencies)).toBe(0)
    expect(api.testMagpieConnection).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "magpie", "status"], dependencies)).toBe(0)
    expect(api.getMagpieStatus).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "magpie", "catalog"], dependencies)).toBe(0)
    expect(api.getMagpieCatalog).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "magpie", "refresh", "--executor-id", "claude-code"], dependencies)).toBe(0)
    expect(api.refreshMagpieCatalog).toHaveBeenCalledWith("claude-code", {})
  })

  it("supports hero settings, models, emergency team, default hero, and scenario favorites", async () => {
    const { dependencies, api } = createDependencies({
      getHeroRealtimeDashboard: vi.fn().mockResolvedValue({ items: [{ heroId: "h1", heroName: "Coder", executorType: "claude", rank: 1, grade: "S", status: "Running" }] }),
      listHeroScenarios: vi.fn().mockResolvedValue([{ scriptKey: "code_review", version: 1, heroIds: ["h1"] }]),
      listScenarioSelectableHeroes: vi.fn().mockResolvedValue([{ id: "h1", name: "Coder", executorType: "claude" }]),
      listHeroScenarioFavorites: vi.fn().mockResolvedValue([{ id: "fav-1", name: "Default", version: 1 }]),
    })

    expect(await runCli(["node", "hagi", "hero", "dashboard", "--limit", "5"], dependencies)).toBe(0)
    expect(api.getHeroRealtimeDashboard).toHaveBeenCalledWith(5)

    expect(await runCli(["node", "hagi", "hero", "cli", "enable", "--id", "claude-code"], dependencies)).toBe(0)
    expect(api.updateHeroAgentCliEnablement).toHaveBeenCalledWith("claude-code", true)

    expect(await runCli(["node", "hagi", "hero", "cli", "disable", "--id", "codex"], dependencies)).toBe(0)
    expect(api.updateHeroAgentCliEnablement).toHaveBeenCalledWith("codex", false)

    expect(await runCli(["node", "hagi", "hero", "model", "create", "--from", '{"agentCliId":"claude-code","name":"sonnet"}'], dependencies)).toBe(0)
    expect(api.createHeroModel).toHaveBeenCalledWith({ agentCliId: "claude-code", name: "sonnet" })

    expect(await runCli(["node", "hagi", "hero", "model", "update", "--id", "m1", "--from", '{"agentCliId":"claude-code","name":"opus"}'], dependencies)).toBe(0)
    expect(api.updateHeroModel).toHaveBeenCalledWith("m1", { agentCliId: "claude-code", name: "opus" })

    expect(await runCli(["node", "hagi", "hero", "model", "sync", "--id", "m1", "--agent-cli-id", "claude-code", "--sync-token", "tok"], dependencies)).toBe(0)
    expect(api.syncHeroModel).toHaveBeenCalledWith("m1", { agentCliId: "claude-code", syncToken: "tok" })

    expect(await runCli(["node", "hagi", "hero", "model", "delete", "--id", "m1", "--agent-cli-id", "claude-code"], dependencies)).toBe(0)
    expect(api.deleteHeroModel).toHaveBeenCalledWith("m1", "claude-code")

    expect(await runCli(["node", "hagi", "hero", "emergency", "get"], dependencies)).toBe(0)
    expect(api.getSpecialEmergencyTeam).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "hero", "emergency", "set", "--hero-id", "h1", "--hero-id", "h2", "--expected-version", "1"], dependencies)).toBe(0)
    expect(api.updateSpecialEmergencyTeam).toHaveBeenCalledWith({ heroIds: ["h1", "h2"], expectedVersion: 1 })

    expect(await runCli(["node", "hagi", "hero", "default", "get"], dependencies)).toBe(0)
    expect(api.getDefaultHero).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "hero", "default", "set", "--hero-id", "h1"], dependencies)).toBe(0)
    expect(api.setDefaultHero).toHaveBeenCalledWith("h1")

    expect(await runCli(["node", "hagi", "hero", "default", "set", "--clear"], dependencies)).toBe(0)
    expect(api.setDefaultHero).toHaveBeenCalledWith(undefined)

    expect(await runCli(["node", "hagi", "hero", "scenario", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "selectable"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "save", "--script-key", "code_review", "--hero-id", "h1", "--expected-version", "2"], dependencies)).toBe(0)
    expect(api.saveHeroScenarioRoster).toHaveBeenCalledWith("code_review", { heroIds: ["h1"], expectedVersion: 2 })

    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "get", "--id", "fav-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "create", "--name", "Custom"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "rename", "--id", "fav-1", "--name", "Renamed", "--expected-version", "1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "update", "--id", "fav-1", "--expected-version", "2"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "delete", "--id", "fav-1", "--expected-version", "2"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "scenario", "favorite", "apply", "--id", "fav-1", "--expected-version", "1"], dependencies)).toBe(0)
  })

  it("supports system info, container, deployment, version, cli-metadata, and planning-directions", async () => {
    const { dependencies, api } = createDependencies({
      getAgentCliMetadata: vi.fn().mockResolvedValue({ schemaVersion: 1, clis: [{ id: "claude-code", family: "Claude", providerType: "CLAUDE_CODE" }], tools: [] }),
    })

    expect(await runCli(["node", "hagi", "system", "info", "--json"], dependencies)).toBe(0)
    expect(api.getSystemInfo).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "container"], dependencies)).toBe(0)
    expect(api.getContainerSettings).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "deployment"], dependencies)).toBe(0)
    expect(api.getDeploymentInfo).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "version"], dependencies)).toBe(0)
    expect(api.getVersionInfo).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "version", "--latest", "--channel", "beta"], dependencies)).toBe(0)
    expect(api.getLatestVersion).toHaveBeenCalledWith("beta")

    expect(await runCli(["node", "hagi", "system", "version", "--list-channels"], dependencies)).toBe(0)
    expect(api.getAvailableChannels).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "version", "--list-versions", "--channel", "stable"], dependencies)).toBe(0)
    expect(api.getVersionsForChannel).toHaveBeenCalledWith("stable")

    expect(await runCli(["node", "hagi", "system", "cli-metadata"], dependencies)).toBe(0)
    expect(api.getAgentCliMetadata).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "planning-directions", "get"], dependencies)).toBe(0)
    expect(api.getPlanningDirectionDefaults).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "planning-directions", "set", "--from", '{"schemaVersion":"1","agentClis":[]}'], dependencies)).toBe(0)
    expect(api.updatePlanningDirectionDefaults).toHaveBeenCalledWith({ schemaVersion: "1", agentClis: [] })
  })
})
