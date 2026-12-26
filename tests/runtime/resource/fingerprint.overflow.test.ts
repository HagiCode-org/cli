import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vite-plus/test"
import { MAX_UNTRACKED_FILES, plainDirectoryFingerprint } from "../../../src/runtime/resource/fingerprint"

const roots: string[] = []

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

describe("plain directory fingerprint over the file limit", () => {
  it("gives a tree over the limit a fingerprint no other run can share", () => {
    const root = mkdtempSync(join(tmpdir(), "hagi-fingerprint-overflow-"))
    roots.push(root)
    for (let index = 0; index <= MAX_UNTRACKED_FILES; index += 1) {
      writeFileSync(join(root, `f${index}.txt`), "")
    }

    const first = plainDirectoryFingerprint(root, () => 1)
    expect(first).toMatch(/^[0-9a-f]{64}$/)
    expect(plainDirectoryFingerprint(root, () => 1)).toBe(first)
    expect(plainDirectoryFingerprint(root, () => 2)).not.toBe(first)
  }, 120_000)
})
