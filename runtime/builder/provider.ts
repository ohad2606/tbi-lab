/**
 * Build providers: one per build profile (board + programming environment + pinned toolchain).
 * The service owns queueing, limits, the artifact store and cleanup; a provider only turns the
 * files in a private job directory into an image (or diagnostics). Providers never see other
 * jobs, never choose paths outside their job directory and never take options from the client.
 */
import type { ManagedLibrary } from '@tbi-lab/domain';
import type { BuildProfile } from '@tbi-lab/domain';
import type { Diagnostic, FeatureReport } from './protocol.js';

export interface JobContext {
  /** Private, empty, per-job directory (0700). The provider writes only here. */
  dir: string;
  files: { name: string; text: string }[];
  /**
   * Sprint 26: the managed libraries the request pinned, resolved against the registry (the
   * service has checked ids, versions, language, profile and dependencies). Empty: none.
   */
  libraries?: readonly ManagedLibrary[];
  /** Aborted on timeout or resource limit: the provider must stop its processes promptly. */
  signal: AbortSignal;
  /**
   * Sprint 18F: the source is one of the product's curated sketches (never a user's own): its
   * build may leave reusable toolchain state for later jobs (the Arduino core seed).
   */
  curated?: boolean;
}

export interface ProviderOutput {
  ok: boolean;
  /** Absolute path of the finished image inside the job directory (when ok). */
  imagePath?: string;
  features?: FeatureReport;
  sizes?: { program: number; programMax: number; data: number; dataMax: number };
  diagnostics: Diagnostic[];
  /** Sprint 18F: the core seed this build started from (`seeded`), or why it compiled cold. */
  coreSeed?: 'seeded' | 'cold';
  /** Raw toolchain output, already bounded by the provider's output cap. */
  log: { text: string; truncated: boolean };
  failure?: 'compile_error' | 'unsupported_input' | 'internal' | 'size_limit';
}

export interface BuildProvider {
  readonly profile: BuildProfile;
  /** sha256 over the canonical pinned-input record (toolchain file hashes, options). */
  readonly profileHash: string;
  /**
   * Sprint 25 closure: the runtime capabilities the feature analysis assumed (sorted). A stored
   * build analysed for another set is not reused: what it declares (e.g. `requires: input-read`)
   * belongs to that runtime. Absent: the analysis does not depend on the runtime.
   */
  readonly analysisCapabilities?: readonly string[];
  /**
   * ops L2: the version of this profile's own feature analysis (Uno: AVR_FEATURES_ANALYZER),
   * recorded in each build record next to the generic one. A record without it, or of another
   * version, is not reused and its artifact is never downloaded. Absent: no own analysis.
   */
  readonly avrAnalyzer?: number;
  /** Refuse to serve when the installed toolchain does not match the pins. */
  verifyToolchain(): Promise<void>;
  build(job: JobContext): Promise<ProviderOutput>;
  /**
   * Sprint 18F: whether a job in `jobDir` (a path under the service's work root) would start
   * from reusable toolchain state (the core seed). Absent: the provider keeps none.
   */
  hasCoreSeed?(jobDir: string): Promise<boolean>;
  /**
   * PLAN-UNO Phase 3 (ops R2): how the service checks this profile's artifact before publishing
   * it. Absent: the merged Classic ESP32 image rule (exactly 4 MiB, both ESP image headers).
   */
  readonly artifactRule?: ArtifactRule;
}

/** A profile's check of its (untrusted, sandbox-produced) artifact. */
export interface ArtifactRule {
  /** Largest file read from the job directory (bytes; read without following links). */
  maxBytes: number;
  /** Whether the bytes are a publishable artifact for this build; `hostPrefixes`: paths never inside one. */
  accept(bytes: Buffer, out: ProviderOutput, hostPrefixes: readonly string[]): boolean;
  /**
   * PLAN-UNO Phase 3 s5 (ops C17): whether stored bytes, read again for a download, are still a
   * valid artifact of this profile (`programBytes`: the size the build reported, when known).
   * Absent: the profile's artifacts are never downloadable.
   */
  recheck?(bytes: Buffer, hostPrefixes: readonly string[], programBytes?: number): boolean;
}
