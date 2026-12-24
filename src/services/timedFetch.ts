/**
 * fetch that gives up when the server does not answer, so no screen waits forever on a bad connection.
 * An abort rejects like any other network error, so callers handle it as "offline".
 *
 * Uses AbortController instead of AbortSignal.timeout, which is not available on every phone.
 */

export const REQUEST_TIMEOUT_MS = 15_000;
/** Photos are bigger, and a shop's connection can be slow. */
export const PHOTO_TIMEOUT_MS = 45_000;

export function timedFetch(fetchImpl?: typeof fetch, timeoutMs: number = REQUEST_TIMEOUT_MS): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const options = { ...init, signal: controller.signal };
      // Called directly: the global fetch as a method of another object throws "Illegal invocation" in browsers.
      return await (fetchImpl ? fetchImpl(input, options) : fetch(input, options));
    } finally {
      clearTimeout(timer);
    }
  }) as typeof fetch;
}
