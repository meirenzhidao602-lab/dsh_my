# Agent Note: Human-gated source update guardian

Status: implemented

English | [中文](2026-08-22-update-guardian.zh.md)

## Problem

A DSH checkout can carry local commits while its official remote and profile-installed plugins continue to release independently. `git pull` detects textual conflicts only while changing the active worktree, and a package-market update can accept a release whose DSH peer ranges exclude the checkout. Neither path provides one reviewable decision that fixes the local commit, upstream commit, installed profile, validation evidence, and recovery point before mutation.

## Decision

`@deepseek-ai/dsh-update-guardian` is one opt-in dual-face plugin rather than agent instructions. Its Host half owns the update transaction and a loopback-only HTTP controller; its browser half contributes an `settings.plugins.tab` page. The page leads with a plain-language verdict, confirms whether the current directory changed, and exposes only the next valid action. Counts summarize detected local changes, overlapping changes, and plugin compatibility issues; exact commits, paths, dependency ranges, and validation output are collapsed as technical details. A skill may later interpret unusual failures, but no model participates in the safety decision and the workflow remains available when no model or API key is configured.

Each scan fetches a configured remote branch, records the exact local and upstream SHAs, counts divergence, reads dirty paths, and calls `git merge-tree --write-tree --messages` without changing the working tree. Stage-1 conflict records become a deduplicated path list. The scan also reads every installed profile package reported by `pnpm list --depth Infinity`; a package blocks the candidate when one of its valid `@deepseek-ai/dsh-*` peer ranges excludes the candidate root version. Dirty paths, merge conflicts, and peer exclusions all produce `blocked`; the plugin never chooses a resolution.

A conflict-free scan produces `review-required`, not approval. Validation creates a private temporary root and a detached candidate worktree at the recorded local SHA, merges the recorded upstream SHA with `--no-commit`, and runs configured literal argv commands through `ctx.subprocess`. The default bundle uses a frozen install and build. Every command has configurable output, timeout, and process-tree termination limits. Teardown aborts the single live transaction, waits for subprocess quiescence, unregisters the worktree, and removes only the owned temporary root.

Successful validation creates an opaque in-memory plan id bound to the recorded commit pair. Apply requires that id and rechecks HEAD, the remote-tracking ref, and a clean worktree. Any movement invalidates the plan. The plugin creates a timestamped recovery branch at the old HEAD before merging the exact upstream SHA. An unexpected merge failure is aborted; no hard reset or automatic conflict resolution occurs. A successful merge reports the recovery branch and `restartRequired`; the live DSH process is never replaced or restarted by its own plugin.

The controller accepts only same-origin requests arriving from a loopback socket, independently of the main Web server bind. Mutation routes require JSON and enforce a configurable body cap. This keeps repository write authority unavailable to LAN browsers and cross-origin pages even when the rest of the Web surface is reachable from a network.

## Composition

`@deepseek-ai/dsh-update-guardian` ships both the `dsh.bundle` metadata and the dual-face runtime, with the exact client artifact allowlist. The package is not inserted into `dsh-web-app`. Installing it adds the one dual-face row and configures the Web profile path. Using one directly installed package is required because the browser module registry resolves client declarations from the profile package root; hiding the runtime behind a bundle dependency can load the Host half while omitting its browser half. Keeping the row opt-in prevents a source mutation surface from appearing merely because the ordinary Web bundle is installed.

## Evidence

Package tests cover merge-tree conflict extraction, blocked validation, isolated validation, exact-SHA application, recovery-branch creation, stale-plan rejection, decision-first browser copy, collapsed technical evidence, action gating, all blocking categories, localized slot registration, same-origin route binding, and the invariant companion. The package typecheck and dual Host/client bundle build cover its two compiler faces and client purity rules. A real opt-in Web composition is used for the product-visible settings flow.

## Limitations

A clean Git merge and successful configured commands do not prove behavioral compatibility; deployments own additional tests and startup smokes through `validationCommands`. Profile inspection evaluates installed manifests only. A not-yet-installed marketplace release must be staged separately before its peer declarations can be audited. Applying a validated merge updates source but deliberately leaves restart and any recovery-branch reset to a person.

## Alternatives considered

**Agent skill as the primary mechanism.** A skill cannot reliably serialize concurrent clicks, own subprocess teardown, enforce loopback HTTP access, or remain available without a model. It is suitable only as an optional reviewer of the evidence the plugin already produced.

**Merge the remote first and inspect conflicts afterward.** This mutates the active worktree before the review gate and makes an interrupted decision part of ordinary repository state.

**Automatically resolve clean merges and restart.** Textual cleanliness is weaker than dependency and runtime compatibility, while a plugin replacing its own loaded code adds a second failure window. The explicit plan and restart boundary keep both decisions visible and recoverable.

## Consequences

The update decision now has one reviewable state machine, exact commit identity, isolated build evidence, profile peer diagnostics, and a recovery branch before source mutation. The cost is an explicit two-step review and restart, temporary worktree disk use, and deployment-owned validation commands; the plugin intentionally cannot promise semantic compatibility or approve an unseen marketplace release.
