// Helpers for values caught in `catch`, which TypeScript types as unknown.
// Browsers throw DOMExceptions, Errors and occasionally plain objects, so
// these read fields defensively instead of assuming an Error instance.

/** The `name` of a thrown value ("AbortError", "NotAllowedError"…), if it has one. */
export function errorName(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null || !("name" in err)) return undefined;
  return typeof err.name === "string" ? err.name : undefined;
}

/** True when an operation was cancelled through an AbortSignal (or the visitor closed a share sheet). */
export const isAbortError = (err: unknown): boolean => errorName(err) === "AbortError";
