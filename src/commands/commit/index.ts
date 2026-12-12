import type { Command } from "commander"
import type { AppDependencies } from "../../runtime/commandContext"
import { registerCommitApplyCommand } from "./apply"
import { registerCommitAutoCommand } from "./auto"
import { registerCommitPlanCommand } from "./plan"

/**
 * `hagi commit`: the Git work of a Super Commit without a session. `plan` reads the uncommitted changes; the caller groups the
 * files and writes the messages; `apply` makes the commits, checks them and pushes. `auto` does all three with one backend AI
 * call and no agent.
 */
export function registerCommitCommands(program: Command, dependencies: AppDependencies): void {
  const commit = program.command("commit").description("Read uncommitted changes and create commits from a plan, without a Super Commit session.")
  registerCommitPlanCommand(commit, dependencies)
  registerCommitApplyCommand(commit, dependencies)
  registerCommitAutoCommand(commit, dependencies)
}
