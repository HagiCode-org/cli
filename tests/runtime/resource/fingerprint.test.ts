import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vite-plus/test"
import { codeStateFingerprint } from "../../../src/runtime/resource/fingerprint"

const roots: string[] = []

function newRoot(prefix: string): string {
  const root = mkdtempSync(join(tmpdir(), prefix))
  roots.push(root)
  return root
}

function git(cwd: string, args: string[]): void {
  const result = spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" })
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`)
  }
}

function repository(): string {
  const root = newRoot("hagi-fingerprint-git-")
  git(root, ["init", "-q", "-b", "main"])
  writeFileSync(join(root, "a.txt"), "one\n")
  git(root, ["add", "a.txt"])
  git(root, ["commit", "-q", "-m", "first"])
  return root
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("code state fingerprint", () => {
  it("is stable for a committed tree and changes with a new commit", () => {
    const root = repository()
    const first = codeStateFingerprint(root)
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(codeStateFingerprint(root)).toBe(first)

    writeFileSync(join(root, "b.txt"), "two\n")
    git(root, ["add", "b.txt"])
    git(root, ["commit", "-q", "-m", "second"])
    expect(codeStateFingerprint(root)).not.toBe(first)
  })

  it("changes with a modified tracked file, and returns to the committed value when it is restored", () => {
    const root = repository()
    const committed = codeStateFingerprint(root)

    writeFileSync(join(root, "a.txt"), "changed\n")
    const modified = codeStateFingerprint(root)
    expect(modified).not.toBe(committed)

    writeFileSync(join(root, "a.txt"), "one\n")
    expect(codeStateFingerprint(root)).toBe(committed)
  })

  it("changes with an untracked file and with the content of that file", () => {
    const root = repository()
    const committed = codeStateFingerprint(root)

    writeFileSync(join(root, "scratch.txt"), "first draft\n")
    const withUntracked = codeStateFingerprint(root)
    expect(withUntracked).not.toBe(committed)

    writeFileSync(join(root, "scratch.txt"), "second draft\n")
    expect(codeStateFingerprint(root)).not.toBe(withUntracked)
  })

  it("covers a repository without any commit", () => {
    const root = newRoot("hagi-fingerprint-empty-git-")
    git(root, ["init", "-q", "-b", "main"])
    writeFileSync(join(root, "draft.txt"), "x\n")
    const fingerprint = codeStateFingerprint(root)
    expect(fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(codeStateFingerprint(root)).toBe(fingerprint)
  })

  it("fingerprints a directory that is not a git tree from its files, and ignores .git and node_modules", () => {
    const root = newRoot("hagi-fingerprint-plain-")
    writeFileSync(join(root, "main.txt"), "alpha")
    const first = codeStateFingerprint(root)
    expect(first).toMatch(/^[0-9a-f]{64}$/)

    mkdirSync(join(root, "node_modules"))
    writeFileSync(join(root, "node_modules", "dep.js"), "ignored")
    expect(codeStateFingerprint(root)).toBe(first)

    writeFileSync(join(root, "main.txt"), "alpha, longer now")
    expect(codeStateFingerprint(root)).not.toBe(first)
  })
})
