/**
 * lib/share.ts
 *
 * Shared checks for the native share sheet (Web Share API), used by every
 * place that offers a Share button.
 */

/** A share the user backed out of, which is not something to report as a failure. */
export function isUserCancellation(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "AbortError";
}

/**
 * Whether this browser can open the native share sheet for `data`.
 *
 * navigator.share is secure-context only and absent on most desktops;
 * canShare, where present, also rules out payloads the platform won't take.
 */
export function canNativeShare(data: ShareData): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  return typeof navigator.canShare !== "function" || navigator.canShare(data);
}
