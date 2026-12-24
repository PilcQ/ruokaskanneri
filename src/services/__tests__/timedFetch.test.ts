import { fetchMyGroup } from '../groups';
import { REQUEST_TIMEOUT_MS, timedFetch } from '../timedFetch';

// jest.mock is hoisted above the imports by babel-jest.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

/** A server that never answers: settles only when the request is aborted. */
const silent = ((_url: RequestInfo | URL, init?: RequestInit) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  })) as typeof fetch;

describe('timedFetch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('gives up when the server does not answer', async () => {
    const result = expect(timedFetch(silent, 1000)('https://x')).rejects.toThrow('aborted');
    await jest.advanceTimersByTimeAsync(1000);
    await result;
  });

  it('keeps the request options and leaves no timer behind', async () => {
    const seen: RequestInit[] = [];
    const ok = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init!);
      return { ok: true };
    }) as unknown as typeof fetch;
    await timedFetch(ok)('https://x', { method: 'POST', body: 'a' });
    expect(seen[0]).toMatchObject({ method: 'POST', body: 'a' });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('shows the group screen as offline instead of loading forever', async () => {
    const result = fetchMyGroup({
      cfg: { url: 'https://x', key: 'k' },
      session: async () => ({ accessToken: 't', userId: 'u' }),
      fetchImpl: silent,
    });
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await result).toEqual({ ok: false, error: 'offline' });
  });
});
