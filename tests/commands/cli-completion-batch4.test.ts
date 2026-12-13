import { describe, expect, it, vi } from "vite-plus/test"
import { createCliApp, runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies } from "./testHelpers"

describe("CLI Batch 4 parity completion commands", () => {
  it("supports scrum item by-ref and renders --help cleanly for every top-level group", async () => {
    const { dependencies, api } = createDependencies({
      listScrumItemsByReference: vi.fn().mockResolvedValue([
        {
          role: "responsible",
          item: {
            id: "ITEM-1",
            type: "task",
            title: "Verify CLI",
            status: "in-progress",
            description: "",
            acceptance: [],
            repositories: [],
            initiativeId: null,
            sprintId: null,
            rank: "0|a",
            responsible: null,
            links: [],
            revision: 1,
            createdAt: "2026-12-13T00:00:00Z",
            updatedAt: "2026-12-13T00:00:00Z",
            closedAt: null,
            closeOutcome: null,
            archivedAt: null,
            severity: null,
            source: null,
            sourceReference: null,
            foundIn: null,
          },
        },
      ]),
    })

    expect(await runCli(["node", "hagi", "scrum", "item", "by-ref", "--kind", "proposal", "--id", "prop-1"], dependencies)).toBe(0)
    expect(api.listScrumItemsByReference).toHaveBeenCalledWith("proposal", "prop-1")

    const app = createCliApp(dependencies)
    const visited: string[] = []
    async function visit(command: (typeof app.commands)[number], path: string[]): Promise<void> {
      const fullPath = [...path, command.name()]
      visited.push(fullPath.join(" "))
      expect(command.description(), fullPath.join(" ")).not.toBe("")
      const help = createDependencies()
      expect(await runCli(["node", "hagi", ...fullPath, "--help"], help.dependencies), `${fullPath.join(" ")} --help`).toBe(0)
      expect(help.stdout.join("").length, `${fullPath.join(" ")} help output`).toBeGreaterThan(0)
      for (const child of command.commands) {
        await visit(child, fullPath)
      }
    }

    for (const group of app.commands) {
      await visit(group, [])
    }
    expect(visited.length).toBeGreaterThan(150)
  })

  it("supports project create-demo, chat extras, and skills preset gallery-install stream", async () => {
    const { dependencies, api, stdout } = createDependencies()

    expect(await runCli(["node", "hagi", "project", "create-demo", "--json"], dependencies)).toBe(0)
    expect(api.createDemoProject).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "chat", "cession-id", "--session-id", "sess-1"], dependencies)).toBe(0)
    expect(api.updateSessionCessionId).toHaveBeenCalledWith("sess-1")

    expect(await runCli(["node", "hagi", "chat", "convert-prompt", "--session-id", "sess-1", "--locale", "zh-CN"], dependencies)).toBe(0)
    expect(api.getConvertToProposalHagiSkillPrompt).toHaveBeenCalledWith("sess-1", "zh-CN")

    expect(
      await runCli(
        ["node", "hagi", "skills", "preset", "gallery-install", "--id", "skill-1", "--source", "github", "--slug", "demo-skill"],
        dependencies,
      ),
    ).toBe(0)
    expect(api.streamInstallSkill).toHaveBeenCalledWith({ id: "skill-1", source: "github", skillSlug: "demo-skill" })
    expect(stdout.join("")).toContain("[completed] succeeded")
  })

  it("supports hero cli clear-icon and hero avatar management commands", async () => {
    const { dependencies, api } = createDependencies({
      getSessionImages: vi.fn().mockResolvedValue([{ imageId: "img-1", fileName: "shot.png", contentType: "image/png", fileSize: 120 }]),
    })

    expect(await runCli(["node", "hagi", "hero", "cli", "clear-icon", "--id", "claude-code"], dependencies)).toBe(0)
    expect(api.clearAgentCliIcon).toHaveBeenCalledWith("claude-code")

    expect(await runCli(["node", "hagi", "hero", "avatar", "catalog"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "avatar", "list"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "avatar", "delete", "--id", "av-1"], dependencies)).toBe(0)
    expect(api.deleteSharedCustomAvatar).toHaveBeenCalledWith("av-1")

    expect(await runCli(["node", "hagi", "hero", "avatar", "reorder", "--avatar-id", "a1", "--avatar-id", "a2"], dependencies)).toBe(0)
    expect(api.reorderSharedCustomAvatars).toHaveBeenCalledWith(["a1", "a2"])

    expect(await runCli(["node", "hagi", "hero", "avatar", "rotation"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "avatar", "apply-rotation", "--from", '{"groupKeys":["default"],"allowRepeat":true}'], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "hero", "avatar", "plugin-enable", "--catalog-key", "cat-1", "--enabled", "false"], dependencies)).toBe(0)
    expect(api.setAvatarPluginEnablement).toHaveBeenCalledWith("cat-1", false)
    expect(await runCli(["node", "hagi", "hero", "avatar", "plugin-enable", "--catalog-key", "cat-1", "--enabled", "invalid"], dependencies)).toBe(
      EXIT_CODES.USAGE,
    )
  })

  it("supports config docs, voice-reminders, chat-profile, doubao, images, and hagi-input", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "config", "docs", "index"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "docs", "provider", "--type", "llm", "--file", "openai.md"], dependencies)).toBe(0)
    expect(api.getDocsProviderPreset).toHaveBeenCalledWith("llm", "openai.md")

    expect(await runCli(["node", "hagi", "config", "voice-reminders"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "chat-profile"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "doubao", "status"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "doubao", "test", "--from", '{"appId":"a1","accessToken":"tok"}'], dependencies)).toBe(0)
    expect(api.testDoubaoConnection).toHaveBeenCalledWith({ appId: "a1", accessToken: "tok" })

    expect(await runCli(["node", "hagi", "config", "images", "list", "--session-id", "sess-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "images", "get", "--session-id", "sess-1", "--image-id", "img-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "config", "images", "delete", "--session-id", "sess-1", "--image-id", "img-1"], dependencies)).toBe(0)
    expect(api.deleteImage).toHaveBeenCalledWith("sess-1", "img-1")

    expect(await runCli(["node", "hagi", "config", "hagi-input", "--content", "hello", "--source-context", "cli"], dependencies)).toBe(0)
    expect(api.persistHagiInput).toHaveBeenCalledWith({ content: "hello", sourceContext: "cli" })
  })

  it("supports system version index/validate, tips, promotes, and app image/message storage management", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(["node", "hagi", "system", "version", "--index"], dependencies)).toBe(0)
    expect(api.getVersionIndex).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "version", "--validate-channel", "stable"], dependencies)).toBe(0)
    expect(api.validateChannelOrdering).toHaveBeenCalledWith("stable")

    expect(await runCli(["node", "hagi", "system", "tips"], dependencies)).toBe(0)
    expect(api.getSystemTips).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "promotes"], dependencies)).toBe(0)
    expect(api.getSystemPromotes).toHaveBeenCalledTimes(1)

    expect(await runCli(["node", "hagi", "system", "app", "image-files"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "image-detail", "--owner-id", "sess-1", "--image-id", "img-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "image-delete", "--owner-id", "sess-1", "--image-id", "img-1"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "image-delete-bulk", "--from", '{"skipCount":0,"maxResultCount":10}'], dependencies)).toBe(0)

    expect(await runCli(["node", "hagi", "system", "app", "message-files"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "message-detail", "--shard-key", "default"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "message-validate", "--shard-key", "default"], dependencies)).toBe(0)
    expect(await runCli(["node", "hagi", "system", "app", "message-delete", "--shard-key", "default"], dependencies)).toBe(0)
  })
})
