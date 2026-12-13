export type Access = 'offer' | 'locked' | 'checking' | 'login' | 'ready' | 'retry' | 'clearing' | 'clearFailed';
export class AccessDenied extends Error {}

export async function verifyAccess(role: string, account: () => Promise<{ role: string }>) {
  const current = await account();
  if (current.role !== role) throw new AccessDenied('This account is for another Yamu app.');
}

export function recoveryAction(error: unknown) {
  return error instanceof AccessDenied ? 'clear' : 'retry';
}
