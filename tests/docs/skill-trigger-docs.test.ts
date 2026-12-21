import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"

const read = (relative: string): string => readFileSync(path.resolve(__dirname, "../..", relative), "utf8")

const skill = read("skills/hagi/SKILL.md")
const openai = read("skills/hagi/agents/openai.yaml")
const description = skill.match(/^description: (.*)$/m)?.[1] ?? ""

describe("hagi skill trigger keywords", () => {
  it("names the environment signals that mean the agent is inside HagiCode", () => {
    for (const word of ["HAGI_SESSION_ID", "HAGI_PROJECT_ID", "HAGI_API_BASE_URL", "inside HagiCode"]) {
      expect(description, word).toContain(word)
    }
  })

  it("tells the agent to load the skill before reading the file system", () => {
    expect(description).toMatch(/load this skill FIRST/)
    expect(description).toMatch(/not from the file system/)
    for (const word of ["项目有哪些仓库", "进行中的提案", "什么时候触发", "装了哪些技能"]) {
      expect(description, word).toContain(word)
    }
  })

  it("tells the agent to trigger without the user saying hagi", () => {
    expect(description).toMatch(/proactively/)
    expect(description).toMatch(/never says hagi/)
  })

  it("carries the intent keywords in English and Chinese", () => {
    for (const word of ["projects", "proposals", "Super Commit", "hagi agent lock", "我的项目", "提案", "会话", "计划任务", "技能", "待办", "提交代码", "HagiCode 环境"]) {
      expect(description, word).toContain(word)
    }
  })

  it("keeps the same signals in the agent metadata", () => {
    for (const word of ["HAGI_SESSION_ID", "我的项目", "提交代码", "allow_implicit_invocation: true"]) {
      expect(openai, word).toContain(word)
    }
  })

  it("opens the body with a quick start and a proactive-use table before the rules", () => {
    const quickStart = skill.indexOf("## Quick start in a HagiCode session")
    const proactive = skill.indexOf("## Use it proactively")
    const rules = skill.indexOf("## Core rules")
    expect(quickStart).toBeGreaterThan(0)
    expect(proactive).toBeGreaterThan(quickStart)
    expect(rules).toBeGreaterThan(proactive)

    const body = skill.slice(quickStart, rules)
    for (const word of [
      "HAGI_PROJECT_ID",
      "hagi project repositories",
      "hagi proposal list",
      "hagi cadence trigger list",
      "hagi skills local list",
      "hagi backlog brief",
      "hagi agent lock acquire",
      "auto-compose-commit",
      "Change state only when asked",
    ]) {
      expect(body, word).toContain(word)
    }
  })
})
