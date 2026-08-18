/**
 * Decides whether an incoming progress write wins.
 *
 * Newest wins, judged by when the change happened on the phone. A rejected
 * write is answered with the server's own copy so the client converges on
 * something real rather than retrying forever.
 *
 * TODO (see the offline-content spec's "device clock skew" section): this
 * trusts the phone's clock. A device set in the past can have its writes
 * rejected forever. The clamp below only defends against the future case. The
 * robust fix is a monotonic version counter per progress row, deliberately not
 * built yet.
 */

export interface ConflictDecision {
  accept: boolean;
  effectiveUpdatedAt: Date;
}

/** How far ahead of the server a phone's clock may be before we distrust it. */
const DEFAULT_MAX_SKEW_MS = 5 * 60 * 1000;

export function decideProgressWrite(
  clientUpdatedAt: Date | null,
  serverUpdatedAt: Date | null,
  now: Date,
  maxSkewMs: number = DEFAULT_MAX_SKEW_MS
): ConflictDecision {
  // No timestamp at all: an older client. Accept and stamp it ourselves.
  if (!clientUpdatedAt) {
    return { accept: true, effectiveUpdatedAt: now };
  }

  const effectiveUpdatedAt =
    clientUpdatedAt.getTime() > now.getTime() + maxSkewMs ? now : clientUpdatedAt;

  if (!serverUpdatedAt) {
    return { accept: true, effectiveUpdatedAt };
  }

  return {
    accept: effectiveUpdatedAt.getTime() >= serverUpdatedAt.getTime(),
    effectiveUpdatedAt,
  };
}
