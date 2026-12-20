import { describe, expect, it, vi } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies, createSkillKit } from "./testHelpers"

const kit = (...args: string[]) => ["node", "hagi", "skills", "kit", ...args]

describe("hagi skills kit loads-for-every-hero", () => {
  it("turns the load on for the named kit and prints the new state as JSON", async () => {
    const made = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "kit-team", name: "Team Skills" })]),
    })

    expect(await runCli(kit("loads-for-every-hero", "--kit", "Team Skills", "--enable", "--json"), made.dependencies)).toBe(0)
    expect(made.api.setSkillKitLoadsForEveryHero).toHaveBeenCalledExactlyOnceWith("kit-team", true)
    expect(JSON.parse(made.stdout.join("")).kit).toMatchObject({ id: "kit-team", loadsForEveryHero: true })
  })

  it("turns the load off with --disable", async () => {
    const made = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "kit-team", name: "Team Skills" })]),
    })

    expect(await runCli(kit("loads-for-every-hero", "--kit", "kit-team", "--disable"), made.dependencies)).toBe(0)
    expect(made.api.setSkillKitLoadsForEveryHero).toHaveBeenCalledExactlyOnceWith("kit-team", false)
    expect(made.stdout.join("")).toContain("loads for every Hero: no.")
  })

  it.each([
    ["neither flag", []],
    ["both flags", ["--enable", "--disable"]],
  ])("refuses %s with a usage error before any change", async (_label, flags) => {
    const made = createDependencies()

    expect(await runCli(kit("loads-for-every-hero", "--kit", "kit-team", ...flags), made.dependencies)).toBe(2)
    expect(made.api.setSkillKitLoadsForEveryHero).not.toHaveBeenCalled()
  })

  it("shows the Every Hero column in the kit list", async () => {
    const made = createDependencies({
      listSkillKits: vi.fn().mockResolvedValue([createSkillKit({ id: "kit-team", name: "Team Skills", loadsForEveryHero: true })]),
    })

    expect(await runCli(kit("list"), made.dependencies)).toBe(0)
    expect(made.stdout.join("")).toContain("Every Hero")
    expect(made.stdout.join("")).toContain("yes")
  })
})
