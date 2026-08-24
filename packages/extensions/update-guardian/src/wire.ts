/** JSON values shared by the Host audit route and browser update center. */

import type { Branded } from '@deepseek-ai/dsh-brand'

/** Opaque identifier binding approval to one local/upstream commit pair. */
export type UpdatePlanId = Branded<'UpdatePlanId'>

/** One installed package whose DSH peer range excludes the candidate release. */
export interface ProfilePeerIssue {
  packageName: string
  packageVersion: string
  peerName: string
  peerRange: string
  candidateVersion: string
}

/** Result of comparing committed local work, the fetched upstream ref, and the profile. */
export interface UpdateAudit {
  localSha: string
  upstreamSha: string
  remote: string
  branch: string
  ahead: number
  behind: number
  dirtyPaths: readonly string[]
  conflictPaths: readonly string[]
  profilePeerIssues: readonly ProfilePeerIssue[]
  candidateVersion?: string
  scannedAt: string
}

/** Validation command result retained for human review. */
export interface ValidationResult {
  argv: readonly string[]
  exitCode: number | null
  signal: string | null
  output: string
}

/** Current single-transaction state. */
export type GuardianPhase =
  | 'idle'
  | 'scanning'
  | 'blocked'
  | 'review-required'
  | 'validating'
  | 'ready'
  | 'applying'
  | 'applied'
  | 'failed'

/** Complete browser projection of the guardian controller. */
export interface GuardianStatus {
  phase: GuardianPhase
  audit?: UpdateAudit
  planId?: UpdatePlanId
  validation: readonly ValidationResult[]
  backupBranch?: string
  message?: string
  restartRequired: boolean
}
