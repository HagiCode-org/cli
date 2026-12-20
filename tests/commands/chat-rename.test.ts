import { describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { PCode_Models_SessionType } from "../../src/generated/api/models/PCode_Models_SessionType"
import { createDependencies, createSession } from "./testHelpers"

const chat = (...args: string[]) => ["node", "hagi", "chat", ...args]

describe("hagi chat rename (registerChatRenameCommand)", () => {
  it("reads the session, writes the new title with the other fields unchanged, and prints a summary", async () => {
    const { dependencies, api, stdout } = createDependencies()
    const current = { ...createSession("chat-1", PCode_Models_SessionType.CHAT), metadata: '{"role":"master"}' }
    api.getSession.mockResolvedValue(current)

    expect(await runCli(chat("rename", "--session-id", "chat-1", "--title", "  New title  "), dependencies)).toBe(0)

    expect(api.getSession).toHaveBeenCalledExactlyOnceWith("chat-1")
    expect(api.updateSession).toHaveBeenCalledExactlyOnceWith("chat-1", {
      title: "New title",
      description: current.description,
      status: current.status,
      metadata: '{"role":"master"}',
    })
    expect(stdout.join("")).toContain("Chat renamed")
    expect(stdout.join("")).toContain("New title")
  })

  it("prints the renamed session as JSON", async () => {
    const { dependencies, api, stdout } = createDependencies()
    api.getSession.mockResolvedValue(createSession("chat-1", PCode_Models_SessionType.CHAT))

    expect(await runCli(chat("rename", "--session-id", "chat-1", "--title", "Renamed", "--json"), dependencies)).toBe(0)

    expect(JSON.parse(stdout.join("")).session.title).toBe("Renamed")
  })

  it("rejects a blank title before any backend call", async () => {
    const { dependencies, api } = createDependencies()

    expect(await runCli(chat("rename", "--session-id", "chat-1", "--title", "   "), dependencies)).toBe(2)

    expect(api.getSession).not.toHaveBeenCalled()
    expect(api.updateSession).not.toHaveBeenCalled()
  })
})
