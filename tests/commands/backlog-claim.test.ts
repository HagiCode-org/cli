import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { EXIT_CODES } from "../../src/runtime/errors"
import type { BacklogClaimDto, BacklogItemDto, BacklogResponsibleDto } from "../../src/runtime/backlogMapping"
import { createDependencies, createSession } from "./testHelpers"
import { createBacklogItem } from "./backlogTestHelpers"

const backlog = (...args: string[]) => ["node", "hagi", "backlog", ...args]

type GoldenCase = {
  name: string
  item: {
    status: string
    archived?: boolean
    responsible: { kind: string; id: string; via?: { kind: string; id: string } } | null
  }
  caller: { kind: string; id: string; session?: string }
  expected: {
    result: "ok" | "rejected"
    reason?: "owned" | "closed" | "archived"
    owner?: { kind: string; id: string; via?: { kind: string; id: string } }
    responsible?: { kind: string; id: string; via?: { kind: string; id: string } }
    status?: string
    eventNote?: string
  }
}

const golden = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "backlog", "claim-cases.json"), "utf8")) as {
  cases: GoldenCase[]
  concurrent: { callers: Array<{ kind: string; id: string; session?: string }> }
}

/** A responsible party in the DTO shape the facade returns. */
function holder(value: { kind: string; id: string; via?: { kind: string; id: string } } | null | undefined): BacklogResponsibleDto | null {
  return value ? { kind: value.kind, id: value.id, via: value.via ?? null } : null
}

describe("hagi backlog item claim", () => {
  it("claims an unowned item for the calling agent, with its session", async () => {
    const claim: BacklogClaimDto = {
      succeeded: true,
      rejection: null,
      item: createBacklogItem("item-1", {
        status: "in-progress",
        responsible: holder({ kind: "agent", id: "s-a", via: { kind: "session", id: "s-a" } }),
      }),
      owner: null,
      tookOverOrphan: false,
    }
    const { dependencies, api, stdout } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue(claim),
      getSession: vi.fn().mockResolvedValue({ ...createSession("s-a"), chatExecutorType: "CodexCli" }),
    })

    expect(await runCli(backlog("item", "claim", "item-1", "--actor", "agent", "--session", "s-a"), dependencies)).toBe(0)
    expect(api.claimBacklogItem).toHaveBeenCalledWith({
      actor: { kind: "agent", id: "codex", session: "s-a" },
      itemId: "item-1",
    })
    expect(stdout.join("")).toContain("Claimed item item-1 for agent:codex.")
  })

  it("says when it took over from a lost owner", async () => {
    const claim: BacklogClaimDto = {
      succeeded: true,
      rejection: null,
      item: createBacklogItem("item-2", { status: "in-progress" }),
      owner: null,
      tookOverOrphan: true,
    }
    const { dependencies, stdout } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue(claim),
    })

    expect(await runCli(backlog("item", "claim", "item-2", "--session", "s-a"), dependencies)).toBe(0)
    expect(stdout.join("")).toContain("took over from a lost owner")
  })

  it("exits non-zero and names the owner when another session holds the item", async () => {
    const claim: BacklogClaimDto = {
      succeeded: false,
      rejection: "owned",
      item: createBacklogItem("item-3", { status: "in-progress" }),
      owner: holder({ kind: "agent", id: "codex", via: { kind: "session", id: "s-b" } }),
      tookOverOrphan: false,
    }
    const { dependencies, stderr, stdout } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue(claim),
    })

    expect(await runCli(backlog("item", "claim", "item-3", "--session", "s-a"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    const message = stderr.join("")
    expect(message).toContain("already held by agent:codex (via session s-b)")
    expect(message).toContain("nothing was changed")
    expect(stdout.join("")).toBe("")
  })

  it("prints the refused claim as JSON with --json, and still exits non-zero", async () => {
    const claim: BacklogClaimDto = {
      succeeded: false,
      rejection: "owned",
      item: createBacklogItem("item-4", { status: "in-progress" }),
      owner: holder({ kind: "human", id: "local" }),
      tookOverOrphan: false,
    }
    const { dependencies, stdout } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue(claim),
    })

    expect(await runCli(backlog("item", "claim", "item-4", "--session", "s-a", "--json"), dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(JSON.parse(stdout.join(""))).toEqual(claim)
  })

  it("refuses a closed item and an archived item, and says what to do first", async () => {
    const closed: BacklogClaimDto = {
      succeeded: false,
      rejection: "closed",
      item: createBacklogItem("item-5", { status: "closed" }),
      owner: null,
      tookOverOrphan: false,
    }
    const archived: BacklogClaimDto = {
      succeeded: false,
      rejection: "archived",
      item: createBacklogItem("item-6", { archived: true }),
      owner: null,
      tookOverOrphan: false,
    }

    const first = createDependencies({ claimBacklogItem: vi.fn().mockResolvedValue(closed) })
    expect(await runCli(backlog("item", "claim", "item-5", "--session", "s-a"), first.dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(first.stderr.join("")).toContain("Reopen it (item reopen)")

    const second = createDependencies({ claimBacklogItem: vi.fn().mockResolvedValue(archived) })
    expect(await runCli(backlog("item", "claim", "item-6", "--session", "s-a"), second.dependencies)).toBe(EXIT_CODES.OPERATION_FAILED)
    expect(second.stderr.join("")).toContain("Unarchive it (item unarchive)")
  })

  it("refuses an agent claim with no session before any call", async () => {
    const { dependencies, api } = createDependencies({ claimBacklogItem: vi.fn() })

    expect(await runCli(backlog("item", "claim", "item-7", "--actor", "agent"), dependencies)).toBe(EXIT_CODES.USAGE)
    expect(api.claimBacklogItem).not.toHaveBeenCalled()
  })

  it("lets exactly one of two callers win a simultaneous claim, and the loser sees the winner", async () => {
    // A stand-in for the backend's atomic ClaimItem: the first claim that reaches it holds the item.
    let owner: BacklogItemDto["responsible"] = null
    const claimOnStandIn = vi.fn(async ({ actor, itemId }: { actor: { kind: string; id: string; session?: string | null }; itemId: string }) => {
      await Promise.resolve()
      if (owner) {
        return {
          succeeded: false,
          rejection: "owned",
          item: createBacklogItem(itemId, { status: "in-progress", responsible: owner }),
          owner,
          tookOverOrphan: false,
        } satisfies BacklogClaimDto
      }
      owner = {
        kind: actor.kind,
        id: actor.id,
        via: actor.session ? { kind: "session", id: actor.session } : null,
      }
      return {
        succeeded: true,
        rejection: null,
        item: createBacklogItem(itemId, { status: "in-progress", responsible: owner }),
        owner: null,
        tookOverOrphan: false,
      } satisfies BacklogClaimDto
    })

    const [a, b] = [createDependencies({ claimBacklogItem: claimOnStandIn }), createDependencies({ claimBacklogItem: claimOnStandIn })]
    const codes = await Promise.all([runCli(backlog("item", "claim", "item-8", "--session", "s-a"), a.dependencies), runCli(backlog("item", "claim", "item-8", "--session", "s-b"), b.dependencies)])

    expect([...codes].sort()).toEqual([0, EXIT_CODES.OPERATION_FAILED].sort())
    const loser = codes[0] === 0 ? b : a
    expect(loser.stderr.join("")).toContain("already held by agent:")
    const winnerSession = codes[0] === 0 ? "s-a" : "s-b"
    expect(loser.stderr.join("")).toContain(`(via session ${winnerSession})`)
  })
})

/**
 * The golden cases whose caller has a session. The CLI names an agent by its session (goal.md section 10, C2 decision), so a
 * caller with no session cannot be written as flags; those cases are the backend's to test (B4).
 */
const cliExpressible = golden.cases.filter((item) => item.caller.kind === "agent" && item.caller.session)

describe("hagi backlog item claim against the golden cases (tests/fixtures/backlog/claim-cases.json)", () => {
  it("replays every session-bearing case through the CLI", () => {
    expect(cliExpressible.length).toBeGreaterThan(0)
  })

  it.each(cliExpressible.map((item) => [item.name, item] as const))("%s", async (_name, item) => {
    const isOk = item.expected.result === "ok"
    const claim: BacklogClaimDto = isOk
      ? {
          succeeded: true,
          rejection: null,
          item: createBacklogItem("golden", {
            status: item.expected.status ?? "in-progress",
            responsible: holder(item.expected.responsible),
          }),
          owner: null,
          tookOverOrphan: item.expected.eventNote === "took over orphaned item",
        }
      : {
          succeeded: false,
          rejection: item.expected.reason ?? null,
          item: createBacklogItem("golden", {
            status: item.item.status,
            archived: item.item.archived === true,
          }),
          owner: holder(item.expected.owner),
          tookOverOrphan: false,
        }

    const { dependencies, stdout, stderr } = createDependencies({
      claimBacklogItem: vi.fn().mockResolvedValue(claim),
    })
    const code = await runCli(backlog("item", "claim", "golden", "--session", item.caller.session ?? ""), dependencies)

    if (isOk) {
      expect(code).toBe(0)
      expect(stdout.join("")).toContain("Claimed item golden")
      return
    }

    expect(code).toBe(EXIT_CODES.OPERATION_FAILED)
    if (item.expected.reason === "owned" && item.expected.owner) {
      const owner = item.expected.owner
      const via = owner.via ? ` (via ${owner.via.kind} ${owner.via.id})` : ""
      expect(stderr.join("")).toContain(`${owner.kind}:${owner.id}${via}`)
    }
  })
})
