# @deepseek-ai/dsh-update-guardian

English | [中文](README.zh.md)

Opt-in DSH source update guardian for the Web profile. One dual-face plugin exposes a loopback-only Host controller and contributes an **Update audit** tab to Plugins settings. The tab leads with a plain-language update verdict, states whether the current directory was changed, and presents only the next permitted action; commit ids, paths, dependency ranges, and command output remain available in a collapsed technical-details section. The controller fetches a configured remote branch, compares the fixed local and upstream commits, reports dirty paths and Git merge conflicts without changing the working tree, and checks installed profile packages whose `@deepseek-ai/dsh-*` peer ranges exclude the candidate release.

`Validate in isolation` is available only after a clean scan. It creates a detached temporary Git worktree at the audited local commit, merges the exact upstream SHA without committing, and runs each configured literal argv command through the DSH subprocess service. The default bundle runs `pnpm install --frozen-lockfile` and `pnpm run build`. A successful validation creates an opaque approval plan in memory; it does not modify the active repository.

`Confirm merge` rechecks the repository HEAD, fetched upstream ref, and clean status against that plan. It then creates a timestamped recovery branch and merges the exact validated upstream SHA. It never updates a moving branch name, never resolves conflicts, never changes a profile package, and never restarts DSH. The page reports the recovery branch and requires a restart after a successful merge.

## Configuration

- `repository`: repository to audit; defaults explicitly to the process working directory.
- `remote` / `branch`: fetched upstream ref; defaults to `origin` / `master`.
- `profileDir`: installed profile inspected for DSH peer compatibility; omit to disable profile checks.
- `validationCommands`: ordered argv arrays executed in the candidate worktree. No shell parses these values.
- `backupBranchPrefix`: recovery branch prefix.
- `maxOutputBytes`, `graceMs`, `timeoutMs`: subprocess output and lifecycle limits.
- `requestMaxBytes`: JSON body cap for the loopback controller.

This package is also the opt-in bundle layer configured for the `web` profile. Install it with `dsh plugin --profile web add @deepseek-ai/dsh-update-guardian`; the bundle and the dual-face plugin deliberately share one package so third-party profile installation gives the browser loader a directly resolvable package. The controller rejects non-loopback clients and cross-origin browser requests even when the main Web server listens on all interfaces.

## Model Experience

None, as this package exposes no tools, prompts, session events, or model-visible state.

#### KV Cache effect

None; the update workflow never assembles a model request.

## Known Limitations and Deferred Work

- A successful Git merge and build cannot prove every behavior is semantically compatible. Deployments should extend `validationCommands` with their relevant tests and smokes.
- Profile inspection checks installed package manifests against the candidate DSH version. It does not download or approve a not-yet-installed third-party plugin release; that release must be staged separately before this check can evaluate its peer declarations.
- Applying a validated merge leaves the running process on its already-loaded code. The operator must restart DSH and may use the reported recovery branch if a later runtime check fails.
