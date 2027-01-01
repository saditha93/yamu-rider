export type Access = 'offer' | 'locked' | 'checking' | 'login' | 'ready' | 'retry' | 'clearing' | 'clearFailed';
export class AccessDenied extends Error {}

export type SessionCheck = 'auth' | 'device' | 'account';

// Abort slow Auth requests without changing how Supabase retries or refreshes.
export async function fetchWithSessionDeadline(
  input: RequestInfo | URL,
  init?: RequestInit,
  fetcher: typeof fetch = fetch,
  deadlineMs = 15000,
): Promise<Response> {
  const caller = init?.signal ?? (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (caller?.aborted) abort();
  else caller?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(abort, deadlineMs);
  try {
    return await fetcher(input, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', abort);
  }
}

export async function verifyAccess(role: string, account: () => Promise<{ role: string }>) {
  const current = await account();
  if (current.role !== role) throw new AccessDenied('This account is for another Yamu app.');
}

export function recoveryAction(error: unknown) {
  return error instanceof AccessDenied ? 'clear' : 'retry';
}
