/** Bounded subprocess execution for update transactions. */

import type { Context } from '@deepseek-ai/cordis'
import { access } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ValidationResult } from './wire.ts'
import type {} from '@deepseek-ai/dsh-subprocess'

/** Fully resolved command runner settings. */
export interface CommandRunnerConfig {
  maxOutputBytes: number
  graceMs: number
  timeoutMs: number
}

/** Non-zero command result with its bounded diagnostic output. */
export class CommandFailure extends Error {
  constructor(
    message: string,
    readonly result: ValidationResult,
  ) {
    super(message)
  }
}

/** Run argv directly through the configured subprocess provider. */
export class CommandRunner {
  constructor(
    private readonly ctx: Context,
    private readonly config: CommandRunnerConfig,
  ) {}

  /**
   * Execute one command and collect bounded stdout/stderr.
   * @param argv - executable followed by literal arguments.
   * @param cwd - command working directory.
   * @param operationSignal - transaction cancellation signal.
   * @param acceptedExitCodes - process exit codes returned instead of rejected.
   * @returns the closed process result and combined diagnostics.
   */
  async run(
    argv: readonly string[],
    cwd: string,
    operationSignal: AbortSignal,
    acceptedExitCodes: readonly number[] = [0],
  ): Promise<ValidationResult> {
    const command = argv[0]
    if (command === undefined || command.length === 0) throw new Error('update-guardian: command argv must not be empty')
    const timeoutSignal = AbortSignal.timeout(this.config.timeoutMs)
    const signal = AbortSignal.any([operationSignal, timeoutSignal])
    const executable = await this.ctx.subprocess.resolveExecutable(command, undefined, signal)
    const nativeArgv = await this.nativeArgv(executable, argv.slice(1))
    const collect = { maxBytes: this.config.maxOutputBytes, tailBytes: this.config.maxOutputBytes }
    const handle = this.ctx.subprocess.spawn({
      argv: nativeArgv,
      cwd,
      stdio: { stdin: 'ignore', stdout: collect, stderr: collect },
      graceMs: this.config.graceMs,
      signal,
    })
    const outcome = await handle.done
    const stdout = handle.collected.stdout?.readFrom(0).text ?? ''
    const stderr = handle.collected.stderr?.readFrom(0).text ?? ''
    const result: ValidationResult = {
      argv,
      exitCode: outcome.exitCode,
      signal: outcome.signal,
      output: [stdout, stderr].filter(Boolean).join('\n'),
    }
    if (outcome.exitCode === null || !acceptedExitCodes.includes(outcome.exitCode)) {
      const cause = timeoutSignal.aborted ? 'timed out' : operationSignal.aborted ? 'cancelled' : `exited with ${String(outcome.exitCode)}`
      throw new CommandFailure(`update-guardian: ${argv.join(' ')} ${cause}`, result)
    }
    return result
  }

  /** Execute pnpm's JavaScript entry directly when Windows resolves its npm `.cmd` shim. */
  private async nativeArgv(executable: string, args: readonly string[]): Promise<readonly string[]> {
    if (process.platform !== 'win32' || basename(executable).toLowerCase() !== 'pnpm.cmd') {
      return [executable, ...args]
    }
    const entry = join(dirname(executable), 'node_modules', 'pnpm', 'bin', 'pnpm.mjs')
    await access(entry)
    return [process.execPath, entry, ...args]
  }
}
