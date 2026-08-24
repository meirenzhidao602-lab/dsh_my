# @deepseek-ai/dsh-update-guardian

English | [中文](README.zh.md)

Opt-in DSH source update guardian for the Web profile. One dual-face plugin exposes a loopback-only Host controller and contributes an **Update audit** tab to Plugins settings. The tab leads with a plain-language update verdict, states whether the current directory was changed, and presents only the next permitted action; commit ids, paths, dependency ranges, and command output remain available in a collapsed technical-details section. The controller fetches a configured remote branch, compares the fixed local and upstream commits, reports dirty paths and Git merge conflicts without changing the working tree, and checks installed profile packages whose `@deepseek-ai/dsh-*` peer ranges exclude the candidate release.

`Validate in isolation` is available only after a clean scan. It creates a detached temporary Git worktree at the audited local commit, merges the exact upstream SHA without committing, and runs each configured literal argv command through the DSH subprocess service. The default bundle runs `pnpm install --frozen-lockfile` and `pnpm run build`. A successful validation creates an opaque approval plan in memory; it does not modify the active repository.

`Confirm merge` rechecks the repository HEAD, fetched upstream ref, and clean status against that plan. It then creates a timestamped recovery branch and merges the exact validated upstream SHA. It never updates a moving branch name, resolves conflicts, or changes a profile package. The page reports the recovery branch and requires a restart after a successful merge.

Automatic mode runs the same scan, isolated validation, stale-plan recheck, recovery-branch creation, and exact-SHA merge without browser clicks. It stops without mutation for dirty files, text conflicts, profile peer exclusions, validation failures, or repository movement. A checkout that already contains the fetched upstream commit is current even when it has additional local commits. The opt-in Web bundle enables automatic mode after a 30-second startup delay and then checks every six hours; setting `automatic: false` preserves the fully manual flow.

## Configuration

- `repository`: repository to audit; defaults explicitly to the process working directory.
- `remote` / `branch`: fetched upstream ref; defaults to `origin` / `master`.
- `profileDir`: installed profile inspected for DSH peer compatibility; omit to disable profile checks.
- `validationCommands`: ordered argv arrays executed in the candidate worktree. No shell parses these values.
- `backupBranchPrefix`: recovery branch prefix.
- `maxOutputBytes`, `graceMs`, `timeoutMs`: subprocess output and lifecycle limits.
- `requestMaxBytes`: JSON body cap for the loopback controller.
- `automatic`: run the complete safety-gated transaction without browser clicks; defaults to `false` in the plugin API and is enabled by the opt-in bundle.
- `automaticStartupDelayMs` / `automaticIntervalMs`: first-run delay and later audit interval.

This package is also the opt-in bundle layer configured for the `web` profile. Install it with `dsh plugin --profile web add @deepseek-ai/dsh-update-guardian`; the bundle and the dual-face plugin deliberately share one package so third-party profile installation gives the browser loader a directly resolvable package. The controller rejects non-loopback clients and cross-origin browser requests even when the main Web server listens on all interfaces.

## Model Experience

None, as this package exposes no tools, prompts, session events, or model-visible state.

#### KV Cache effect

None; the update workflow never assembles a model request.

## Known Limitations and Deferred Work

- A successful Git merge and build cannot prove every behavior is semantically compatible. Deployments should extend `validationCommands` with their relevant tests and smokes.
- Profile inspection checks installed package manifests against the candidate DSH version. It does not download or approve a not-yet-installed third-party plugin release; that release must be staged separately before this check can evaluate its peer declarations.
- The plugin deliberately cannot restart the process that hosts it. The repository desktop wrapper can observe `restartRequired`, stop only the Web service it owns, rebuild the new checkout, and relaunch. External hosts still require an operator-controlled restart.
