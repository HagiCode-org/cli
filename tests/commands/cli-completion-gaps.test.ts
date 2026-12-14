import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { PCode_Models_AIProviderType } from "../../src/generated/api/models/PCode_Models_AIProviderType"
import { PCode_Models_SessionStatus } from "../../src/generated/api/models/PCode_Models_SessionStatus"
import { PCode_Models_SessionType } from "../../src/generated/api/models/PCode_Models_SessionType"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import { createDependencies, createMessage, createMessageList, createPlan, fakeWaitClock, sessionWithStatus } from "./testHelpers"

const cli = (...args: string[]) => ["node", "hagi", ...args]

const tempDirectories: string[] = []

afterEach(async () => {
  await Promise.all(tempDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("AIProviderType completeness on --executor-type", () => {
  it.each([
    PCode_Models_AIProviderType.PI_CLI,
    PCode_Models_AIProviderType.OMP_CLI,
    PCode_Models_AIProviderType.JUNIE_CLI,
    PCode_Models_AIProviderType.DSH_CLI,
    PCode_Models_AIProviderType.ANTIGRAVITY_CLI,
    PCode_Models_AIProviderType.GROK_CLI,
  ])("accepts %s in chat create and chat send", async (executorType) => {
    const made = createDependencies()

    expect(await runCli(cli("chat", "create", "--title", "T", "--project-id", "project-1", "--executor-type", executorType), made.dependencies)).toBe(0)
    expect(made.api.createChatSession).toHaveBeenCalledWith(expect.objectContaining({ executorType }))

    expect(await runCli(cli("chat", "send", "--session-id", "chat-1", "--content", "hello", "--executor-type", executorType), made.dependencies)).toBe(0)
    expect(made.api.sendMessage).toHaveBeenCalledWith("chat-1", expect.objectContaining({ executorType }))
  })
})

describe("chat get --wait and chat answer", () => {
  it("polls chat get --wait until WaitingForReply and prints the answer pointer", async () => {
    const clock = fakeWaitClock()
    const getSession = vi
      .fn()
      .mockResolvedValueOnce(sessionWithStatus("chat-1", "Executing", PCode_Models_SessionType.CHAT))
      .mockResolvedValueOnce(sessionWithStatus("chat-1", "WaitingForReply", PCode_Models_SessionType.CHAT))
    const getSessionMessages = vi.fn().mockResolvedValue(
      createMessageList({
        messages: [
          {
            ...createMessage("m-q", []),
            userQuestion: {
              questionId: "q-1",
              state: "pending",
              limits: { maxAnswerLength: 500, maxValuesPerQuestion: 5 },
              questions: [
                {
                  question: "Pick colour",
                  header: "Colour",
                  multiSelect: false,
                  allowCustomAnswer: false,
                  isSecret: false,
                  options: [
                    { label: "Red", description: "r" },
                    { label: "Blue", description: "b" },
                  ],
                },
              ],
            },
          },
        ],
      }),
    )
    const made = createDependencies({ getSession, getSessionMessages })

    expect(await runCli(cli("chat", "get", "--session-id", "chat-1", "--wait", "--json"), { ...made.dependencies, ...clock })).toBe(0)
    const payload = JSON.parse(made.stdout.join(""))
    expect(payload.wait.settled).toBe(true)
    expect(payload.wait.pendingQuestion.questionId).toBe("q-1")
  })

  it("answers a pending chat question through hagi chat answer", async () => {
    const getSessionMessages = vi.fn().mockResolvedValue(
      createMessageList({
        messages: [
          {
            ...createMessage("m-q", []),
            userQuestion: {
              questionId: "q-1",
              state: "pending",
              limits: { maxAnswerLength: 500, maxValuesPerQuestion: 5 },
              questions: [
                {
                  question: "Pick colour",
                  header: "Colour",
                  multiSelect: false,
                  allowCustomAnswer: false,
                  isSecret: false,
                  options: [
                    { label: "Red", description: "r" },
                    { label: "Blue", description: "b" },
                  ],
                },
              ],
            },
          },
        ],
      }),
    )
    const answerSessionQuestion = vi.fn().mockResolvedValue({ outcome: "resumed", state: "answered" })
    const made = createDependencies({ getSessionMessages, answerSessionQuestion })

    expect(await runCli(cli("chat", "answer", "--session-id", "chat-1", "--option", "2", "--json"), made.dependencies)).toBe(0)
    expect(answerSessionQuestion).toHaveBeenCalledExactlyOnceWith("chat-1", {
      messageId: "m-q",
      questionId: "q-1",
      answers: [{ question: "Pick colour", values: ["Blue"] }],
    })
  })
})

describe("shared session controls (cancel, queue, process, workspace)", () => {
  it("cancels an active session", async () => {
    const made = createDependencies()

    expect(await runCli(cli("chat", "cancel", "--session-id", "chat-1", "--json"), made.dependencies)).toBe(0)
    expect(made.api.cancelSession).toHaveBeenCalledExactlyOnceWith("chat-1")
    expect(JSON.parse(made.stdout.join("")).status).toBe("Cancelled")
  })

  it("reads queue status, cancels pending/scheduled messages, and steers queued messages", async () => {
    const made = createDependencies({
      getSessionProcessingStatus: vi.fn().mockResolvedValue({
        sessionId: "p-1",
        isProcessing: true,
        queuedMessageCount: 1,
        scheduledMessageCount: 1,
        queueMessages: [{ index: 0, mode: 1, contentPreview: "next", executionMessageId: "exec-1", canSteer: true }],
        scheduledMessages: [{ index: 0, mode: 1, contentPreview: "later", executionMessageId: "sched-1", canSteer: false }],
      }),
    })

    expect(await runCli(cli("proposal", "queue", "status", "--session-id", "p-1", "--json"), made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).queuedMessageCount).toBe(1)

    expect(await runCli(cli("proposal", "queue", "cancel-pending", "--session-id", "p-1", "--index", "0"), made.dependencies)).toBe(0)
    expect(made.api.cancelPendingMessage).toHaveBeenCalledExactlyOnceWith("p-1", 0)

    expect(await runCli(cli("proposal", "queue", "cancel-scheduled", "--session-id", "p-1", "--message-id", "sched-1"), made.dependencies)).toBe(0)
    expect(made.api.cancelScheduledMessage).toHaveBeenCalledExactlyOnceWith("p-1", "sched-1")

    expect(await runCli(cli("proposal", "queue", "steer", "--session-id", "p-1", "--index", "0", "--execution-message-id", "exec-1"), made.dependencies)).toBe(0)
    expect(made.api.steerQueuedMessage).toHaveBeenCalledExactlyOnceWith("p-1", 0, "exec-1")
  })

  it("rejects invalid queue index before calling backend", async () => {
    const made = createDependencies()

    expect(await runCli(cli("chat", "queue", "cancel-pending", "--session-id", "chat-1", "--index", "-1"), made.dependencies)).toBe(EXIT_CODES.USAGE)
    expect(made.api.cancelPendingMessage).not.toHaveBeenCalled()
  })

  it("inspects process tree and terminates by looking up startedAtUtc when omitted", async () => {
    const made = createDependencies({
      getSessionProcessTree: vi.fn().mockResolvedValue({
        type: "snapshot",
        id: "t-1",
        sessionId: "h-1",
        revision: 2,
        sampleDurationMs: 5,
        platform: "linux",
        rootState: "running",
        slowSampling: false,
        nodes: [
          {
            pid: 4321,
            parentPid: 100,
            name: "claude",
            commandLineRedacted: false,
            commandLineTruncated: false,
            startedAtUtc: "2026-12-13T10:00:00Z",
            status: "running",
            isOrphan: false,
          },
        ],
      }),
    })

    expect(await runCli(cli("hagitask", "process", "tree", "--session-id", "h-1", "--json"), made.dependencies)).toBe(0)
    expect(JSON.parse(made.stdout.join("")).nodes[0].pid).toBe(4321)

    expect(await runCli(cli("hagitask", "process", "terminate", "--session-id", "h-1", "--pid", "4321", "--scope", "subtree"), made.dependencies)).toBe(0)
    expect(made.api.terminateSessionProcess).toHaveBeenCalledExactlyOnceWith("h-1", 4321, "2026-12-13T10:00:00Z", "subtree")
  })

  it("inspects changed files, file diff, and proposal openspec files", async () => {
    const made = createDependencies({
      getSessionChangedFiles: vi.fn().mockResolvedValue({
        sessionId: "p-1",
        revision: 3,
        items: [{ path: "src/index.ts", lastOp: "edit", editCount: 2, lastToolUseId: "tu-1", addedLines: 5, removedLines: 1 }],
      }),
    })

    expect(await runCli(cli("proposal", "workspace", "files", "--session-id", "p-1"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("src/index.ts")

    expect(await runCli(cli("proposal", "workspace", "diff", "--session-id", "p-1", "--path", "src/index.ts", "--full-file"), made.dependencies)).toBe(0)
    expect(made.api.getSessionFileDiff).toHaveBeenCalledExactlyOnceWith("p-1", "src/index.ts", true)

    expect(await runCli(cli("proposal", "workspace", "openspec", "--session-id", "p-1", "--path", "proposal.md"), made.dependencies)).toBe(0)
    expect(made.api.getSessionOpenSpecFile).toHaveBeenCalledExactlyOnceWith("p-1", "proposal.md")
  })

  it("opens a workspace path on the backend machine, defaulting to the file manager", async () => {
    const made = createDependencies()

    expect(await runCli(cli("chat", "workspace", "open", "--session-id", "c-1", "--path", "src"), made.dependencies)).toBe(0)
    expect(made.api.openSessionLocalPath).toHaveBeenLastCalledWith("c-1", "src", "explorer")
    expect(made.stdout.join("")).toContain("on the backend machine")

    const json = createDependencies()
    expect(await runCli(cli("hagitask", "workspace", "open", "--session-id", "h-1", "--path", "/repo/a.ts", "--mode", "VSCode", "--json"), json.dependencies)).toBe(0)
    expect(json.api.openSessionLocalPath).toHaveBeenLastCalledWith("h-1", "/repo/a.ts", "vscode")
    expect(JSON.parse(json.stdout.join(""))).toEqual({ opened: { sessionId: "h-1", path: "/repo/a.ts", mode: "vscode" } })
  })

  it("refuses an unknown open mode before any backend call", async () => {
    const made = createDependencies()

    expect(await runCli(cli("proposal", "workspace", "open", "--session-id", "p-1", "--path", "x", "--mode", "emacs"), made.dependencies)).toBe(2)
    expect(made.api.openSessionLocalPath).not.toHaveBeenCalled()
  })
})

describe("skills local detail and skills base", () => {
  it("reads built-in skill detail", async () => {
    const made = createDependencies()

    expect(await runCli(cli("skills", "local", "detail", "--slug", "hagi", "--json"), made.dependencies)).toBe(0)
    expect(made.api.getBuiltInSkillDetail).toHaveBeenCalledExactlyOnceWith("hagi")
    expect(JSON.parse(made.stdout.join("")).slug).toBe("hagi")
  })

  it("manages user skill bases, excluded folders, routing rules, and skill toggles", async () => {
    const dir = await mkdtemp(join(tmpdir(), "hagi-rules-"))
    tempDirectories.push(dir)
    const rulesFile = join(dir, "rules.json")
    await writeFile(rulesFile, JSON.stringify([{ folder: "team", kitIds: ["kit-1"], exclusive: true }]), "utf8")

    const made = createDependencies()

    expect(await runCli(cli("skills", "base", "list", "--json"), made.dependencies)).toBe(0)
    expect(made.api.listUserSkillBases).toHaveBeenCalledTimes(1)

    expect(await runCli(cli("skills", "base", "add", "--path", "/skills", "--label", "Team"), made.dependencies)).toBe(0)
    expect(made.api.addUserSkillBase).toHaveBeenCalledExactlyOnceWith("/skills", "Team")

    expect(await runCli(cli("skills", "base", "rescan", "--base-id", "base-1"), made.dependencies)).toBe(0)
    expect(made.api.rescanUserSkillBase).toHaveBeenCalledExactlyOnceWith("base-1")

    expect(await runCli(cli("skills", "base", "exclude", "--base-id", "base-1", "--folder", "tmp", "--folder", "draft"), made.dependencies)).toBe(0)
    expect(made.api.setUserSkillBaseExcludedFolders).toHaveBeenCalledExactlyOnceWith("base-1", ["tmp", "draft"])

    expect(await runCli(cli("skills", "base", "rules", "--base-id", "base-1", "--input", rulesFile), made.dependencies)).toBe(0)
    expect(made.api.setUserSkillBaseRoutingRules).toHaveBeenCalledExactlyOnceWith("base-1", [{ folder: "team", kitIds: ["kit-1"], exclusive: true }])

    expect(await runCli(cli("skills", "base", "enable", "--base-id", "base-1", "--skill-slug", "demo"), made.dependencies)).toBe(0)
    expect(made.api.setUserSkillEnabled).toHaveBeenCalledWith("base-1", "demo", true)

    expect(await runCli(cli("skills", "base", "disable", "--base-id", "base-1", "--skill-slug", "demo"), made.dependencies)).toBe(0)
    expect(made.api.setUserSkillEnabled).toHaveBeenCalledWith("base-1", "demo", false)

    expect(await runCli(cli("skills", "base", "remove", "--base-id", "base-1"), made.dependencies)).toBe(0)
    expect(made.api.removeUserSkillBase).toHaveBeenCalledExactlyOnceWith("base-1")
  })
})

describe("plan problems and plan occurrence", () => {
  it("lists problems and manages occurrences", async () => {
    const made = createDependencies({
      listPlanProblems: vi.fn().mockResolvedValue([{ filePath: ".hagicode/plans/bad.yaml", message: "Invalid cron" }]),
      editPlanOccurrence: vi.fn().mockResolvedValue(createPlan("plan-1")),
    })

    expect(await runCli(cli("plan", "problems", "--project-id", "project-1"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("Invalid cron")

    expect(
      await runCli(
        cli("plan", "occurrence", "list", "--project-id", "project-1", "--range-start", "2026-12-13T00:00:00Z", "--collapse-daily", "--json"),
        made.dependencies,
      ),
    ).toBe(0)
    expect(made.api.listPlanOccurrences).toHaveBeenCalledExactlyOnceWith({
      projectId: "project-1",
      rangeStart: "2026-12-13T00:00:00Z",
      collapseDaily: true,
    })

    expect(
      await runCli(
        cli("plan", "occurrence", "edit", "--id", "plan-1", "--occurrence-at", "2026-12-14T02:00:00Z", "--run-at", "2026-12-14T03:00:00Z", "--name", "Moved"),
        made.dependencies,
      ),
    ).toBe(0)
    expect(made.api.editPlanOccurrence).toHaveBeenCalledExactlyOnceWith("plan-1", {
      occurrenceAt: "2026-12-14T02:00:00Z",
      runAt: "2026-12-14T03:00:00Z",
      name: "Moved",
    })

    expect(await runCli(cli("plan", "occurrence", "delete", "--id", "plan-1", "--occurrence-at", "2026-12-14T02:00:00Z"), made.dependencies)).toBe(0)
    expect(made.api.deletePlanOccurrence).toHaveBeenCalledExactlyOnceWith("plan-1", "2026-12-14T02:00:00Z")
  })
})

describe("hagitask catalog, check, delete and proposal validate, unlinked", () => {
  it("reads hagitask catalog, runs check (exiting 30 on failure), and deletes a hagitask session", async () => {
    const made = createDependencies({
      getHagiTaskCatalog: vi.fn().mockResolvedValue({
        items: [
          {
            id: "compose-commit",
            groupId: "g",
            sourceKind: "bundled",
            version: "1.0.0",
            displayName: "Compose",
            title: "Compose",
            description: "desc",
            defaultTitle: "Compose",
            defaultTargetType: "repository",
            allowHeroOverride: true,
            sortOrder: 1,
          },
        ],
        disabledItems: [],
      }),
      checkHagiTaskRequirements: vi.fn().mockResolvedValue({
        presetTaskId: "compose-commit",
        allPassed: false,
        requirements: [{ type: "cli", name: "git", passed: false, message: "missing" }],
      }),
    })

    expect(await runCli(cli("hagitask", "catalog"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("compose-commit")

    made.stdout.length = 0
    expect(await runCli(cli("hagitask", "check", "--task-id", "compose-commit", "--json"), made.dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(JSON.parse(made.stdout.join("")).allPassed).toBe(false)

    expect(await runCli(cli("hagitask", "delete", "--session-id", "ht-1", "--delete-files"), made.dependencies)).toBe(0)
    expect(made.api.deleteSession).toHaveBeenCalledExactlyOnceWith("ht-1", true)
  })

  it("validates proposal stages and lists/reads/imports unlinked OpenSpec changes", async () => {
    const made = createDependencies({
      validateProposalArchive: vi.fn().mockResolvedValue({
        isValid: false,
        errors: [{ code: "OPEN_TASKS", message: "Tasks remain", severity: "error" }],
        warnings: [],
        conflicts: [],
      }),
      listUnlinkedOpenSpecChanges: vi.fn().mockResolvedValue({
        changes: [{ name: "add-feature", title: "Add feature", summary: "s", hasProposalFile: true }],
      }),
      importOpenSpecChanges: vi.fn().mockResolvedValue({
        results: [{ name: "add-feature", status: "IMPORTED" }],
      }),
    })

    expect(await runCli(cli("proposal", "validate", "--session-id", "p-1", "--stage", "archive"), made.dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(made.api.validateProposalArchive).toHaveBeenCalledExactlyOnceWith("p-1")

    expect(await runCli(cli("proposal", "unlinked", "list", "--project-id", "project-1"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("add-feature")

    expect(await runCli(cli("proposal", "unlinked", "file", "--project-id", "project-1", "--change", "add-feature", "--path", "proposal.md"), made.dependencies)).toBe(0)
    expect(made.api.getUnlinkedOpenSpecChangeFile).toHaveBeenCalledExactlyOnceWith("project-1", "add-feature", "proposal.md")

    expect(await runCli(cli("proposal", "unlinked", "import", "--project-id", "project-1", "--change", "add-feature", "--json"), made.dependencies)).toBe(0)
    expect(made.api.importOpenSpecChanges).toHaveBeenCalledExactlyOnceWith("project-1", ["add-feature"])
  })
})
