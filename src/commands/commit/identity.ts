import { CliOperationFailedError, CliUsageError } from "../../runtime/errors"
import type { CommitIdentityDto, HagiApi } from "../../runtime/hagiApi"
import { runGit } from "./git"

/** The options that decide who the commits are by and which trailers they end with. */
export type IdentityOptions = {
  authorName?: string
  authorEmail?: string
  repositoryIdentity?: boolean
  trailerBlock?: string
  trailers?: boolean
}

export const NO_PROFILE_MESSAGE = "No Git profile is saved. Create a Git profile in the Git settings tab, then try again."

const TRAILER_LINE = /^[A-Za-z][A-Za-z-]*: \S.*$/

function readTrailerBlock(options: IdentityOptions): string {
  // Commander turns --no-trailers into trailers === false.
  const none = options.trailers === false
  const block = options.trailerBlock?.replace(/\r\n/g, "\n").trim()
  if (none && block) {
    throw new CliUsageError("--trailer-block and --no-trailers cannot be used together.")
  }
  if (!none && !block) {
    throw new CliUsageError("An identity given on the command line also needs --trailer-block <text> or --no-trailers, so the trailers are never left to a guess.")
  }
  if (block && !block.split("\n").every((line) => TRAILER_LINE.test(line))) {
    throw new CliUsageError("--trailer-block must be lines of the form `Token: value`, one trailer per line.")
  }
  return block ?? ""
}

/**
 * The identity and trailer block the commits use. A caller that already decided them (a Super Commit session that was
 * told the identity the user picked) passes `--author-name`/`--author-email` or `--repository-identity` together with
 * `--trailer-block` or `--no-trailers`; no backend call is made. Without those options the saved default Git profile
 * and trailer settings come from the backend.
 */
export async function resolveIdentity(root: string, options: IdentityOptions, api: Pick<HagiApi, "resolveCommitIdentity">): Promise<CommitIdentityDto> {
  const name = options.authorName?.trim()
  const email = options.authorEmail?.trim()
  const decided = Boolean(name || email || options.repositoryIdentity)
  if (!decided) {
    if (options.trailerBlock !== undefined || options.trailers === false) {
      throw new CliUsageError("--trailer-block and --no-trailers need --author-name and --author-email, or --repository-identity.")
    }
    const resolved = await api.resolveCommitIdentity(root)
    if (!resolved.hasProfile) {
      throw new CliOperationFailedError(NO_PROFILE_MESSAGE, { details: { code: "no-default-git-profile" } })
    }
    return resolved
  }
  if (options.repositoryIdentity && (name || email)) {
    throw new CliUsageError("--repository-identity cannot be used with --author-name or --author-email.")
  }
  const trailerBlock = readTrailerBlock(options)
  if (options.repositoryIdentity) {
    const configuredName = (await runGit(root, ["config", "user.name"])).stdout.trim()
    const configuredEmail = (await runGit(root, ["config", "user.email"])).stdout.trim()
    if (!configuredName || !configuredEmail) {
      throw new CliOperationFailedError("The repository has no Git identity: user.name or user.email is not set.")
    }
    return identityOf(configuredName, configuredEmail, trailerBlock)
  }
  if (!name || !email) {
    throw new CliUsageError("--author-name and --author-email must be given together.")
  }
  return identityOf(name, email, trailerBlock)
}

function identityOf(name: string, email: string, trailerBlock: string): CommitIdentityDto {
  return {
    hasProfile: true,
    profileId: "",
    name,
    email,
    signedOffByEnabled: /^Signed-off-by:/m.test(trailerBlock),
    coAuthoredByMode: /^Co-Authored-By:/im.test(trailerBlock) ? "custom" : "none",
    trailerBlock,
  }
}

/** The options of `apply` and `auto` that carry an identity decided by the caller. */
export function addIdentityOptions<T extends { option: (flags: string, description: string) => T }>(command: T): T {
  return command
    .option("--author-name <name>", "Author and committer name, already decided by the caller. Needs --author-email and --trailer-block or --no-trailers. No backend call is made for the identity.")
    .option("--author-email <email>", "Author and committer email. See --author-name.")
    .option("--repository-identity", "Use the repository's own Git user.name and user.email. Needs --trailer-block or --no-trailers.")
    .option("--trailer-block <text>", "The complete trailer paragraph every commit ends with, one `Token: value` line per trailer, verbatim.")
    .option("--no-trailers", "The commits carry no trailer. Only with --author-name/--author-email or --repository-identity.")
}
