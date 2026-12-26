import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"
import { runCli } from "../../src/main"
import { createDependencies } from "../commands/testHelpers"

const root = path.resolve(__dirname, "../..")
const read = (relative: string) => readFileSync(path.join(root, relative), "utf8")

const reference = read("skills/hagi/references/resources.md")
const skill = read("skills/hagi/SKILL.md")
const cliUsage = read("skills/hagi/references/cli-usage.md")
const readme = read("README.md")

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n${heading}\n`)
  expect(start, `heading ${heading}`).toBeGreaterThanOrEqual(0)
  const next = markdown.indexOf("\n## ", start + heading.length + 2)
  return markdown.slice(start, next < 0 ? undefined : next)
}

/** Every text that documents the shared resources: the whole reference, the resource lines of SKILL.md, and the resource sections of the other docs. */
const resourceDocs: Array<[string, string]> = [
  ["skills/hagi/references/resources.md", reference],
  ["skills/hagi/SKILL.md", skill.split("\n").filter((line) => /agent resource|resources\.md/.test(line)).join("\n")],
  ["skills/hagi/references/cli-usage.md", section(cliUsage, "## Agent resource commands")],
  ["README.md", section(readme, "## Agent Resources")],
]

const VERBS = ["list", "show", "register", "run", "acquire", "release", "report", "history"]

const optionsIn = (text: string) => [...text.matchAll(/(?<![\w-])--[a-z][a-z-]*/g)].map((match) => match[0])

/** Options of other tools the docs quote: git, Gradle and MSBuild. */
const externalOptions = new Set(["--show-toplevel", "--others", "--exclude-standard", "--no-daemon", "--json"])

async function help(...args: string[]): Promise<string> {
  const { dependencies, stdout } = createDependencies()
  expect(await runCli(["node", "hagi", "agent", "resource", ...args, "--help"], dependencies)).toBe(0)
  return stdout.join("")
}

describe("resource docs match the CLI help", () => {
  it("names only subcommands that exist, and only options each subcommand has", async () => {
    const group = await help()
    for (const verb of VERBS) expect(group, verb).toMatch(new RegExp(`^\\s+${verb}\\b`, "m"))
    expect(group).not.toMatch(/^\s+confirm\b/m)

    const helps = new Map<string, string>()
    for (const verb of VERBS) helps.set(verb, await help(verb))

    for (const [file, text] of resourceDocs) {
      for (const match of text.matchAll(/hagi agent resource(?: ([a-z]+))?([^`\n]*)/g)) {
        if (!match[1]) continue
        expect(VERBS, `${file}: verb ${match[1]}`).toContain(match[1])
        for (const option of optionsIn(match[2] ?? "")) {
          if (externalOptions.has(option)) continue
          expect(helps.get(match[1]), `${file}: ${match[1]} ${option}`).toContain(option)
        }
      }

      const allHelp = [...helps.values()].join("\n")
      for (const option of new Set(optionsIn(text))) {
        if (externalOptions.has(option)) continue
        expect(allHelp, `${file}: ${option}`).toContain(option)
      }
    }
  })

  it("names the run command with the same argument shape as the help", async () => {
    const runHelp = await help("run")
    expect(runHelp).toMatch(/<name>/)
    expect(runHelp).toMatch(/<command/)
    expect(reference).toContain("hagi agent resource run <name>")
    for (const option of ["--with", "--memory", "--cpu", "--scope", "--variant", "--timeout"]) {
      expect(runHelp, option).toContain(option)
    }
  })

  it("documents the register flags the CLI has", async () => {
    const registerHelp = await help("register")
    for (const option of ["--system", "--request", "--field", "--required-field", "--parser", "--scope", "--type", "--pin"]) {
      expect(registerHelp, option).toContain(option)
      expect(reference, option).toContain(option)
    }
  })
})

describe("resource reference content", () => {
  it("documents the exit codes the CLI really defines", () => {
    const errors = read("src/runtime/errors.ts")
    expect(errors).toMatch(/USAGE: 2/)
    expect(errors).toMatch(/OPERATION_FAILED: 30/)
    expect(errors).toMatch(/WAIT_TIMEOUT: 31/)
    expect(errors).toMatch(/LOCK_LOST: 32/)
    expect(errors).toMatch(/TRANSPORT: 60/)

    const table = section(reference, "## Exit codes")
    for (const row of ["| `2` |", "| `30` |", "| `31` |", "| `32` |", "| `60` |", "| `127` |", "| `130` |", "| the command's own code |"]) {
      expect(table, row).toContain(row)
    }
    expect(reference).toMatch(/`128`.*signal/)
  })

  it("states the lease and heartbeat numbers, the no-kill rule and the measurement fields", () => {
    for (const text of ["90 seconds", "30 seconds", "OOMPolicy=continue", "peak memory", "oom_kill", "vram=unmeasured", "suggests"]) {
      expect(reference, text).toContain(text)
    }
  })

  it("tells test and build commands to turn off resident node reuse", () => {
    const rules = section(reference, "## Rules for agents")
    expect(rules).toMatch(/^6\. .*resident node reuse/m)
    expect(rules).toContain("-nodeReuse:false")
    expect(rules).toContain("--no-daemon")
    expect(rules).toMatch(/outside the task scope/)
  })

  it("keeps the offline table of D10 in the reference", () => {
    const offline = section(reference, "## Offline")
    expect(offline).toMatch(/host|global/)
    expect(offline).toMatch(/exit `60`/)
    expect(offline).toMatch(/built-in|builtin/)
  })

  it("explains the amount order, the report rules and the pending system registration", () => {
    expect(reference).toMatch(/command line first, then from history, then from the definition/)
    expect(reference).toMatch(/does not declare/)
    expect(reference).toMatch(/pending/)
    expect(reference).toMatch(/web page/)
    expect(reference).toMatch(/never fail anything/)
  })

  it("keeps a memory cap factor off by default and says so", () => {
    expect(reference).toMatch(/memory cap factor/)
    expect(reference).toMatch(/off by default/)
  })

  it("never tells an agent to confirm a registration with the CLI", () => {
    for (const [file, text] of resourceDocs) {
      expect(text, file).not.toMatch(/resource confirm|hagi agent resource confirm/)
    }
    expect(reference).toMatch(/no command to confirm|has no command that confirms/)
  })

  it("is linked from SKILL.md and each doc names the reference", () => {
    expect(skill).toContain("references/resources.md")
    for (const [file, text] of resourceDocs) {
      if (file.endsWith("resources.md")) continue
      expect(text, file).toMatch(/resources\.md|resource run|hagi agent resource/)
    }
  })
})
