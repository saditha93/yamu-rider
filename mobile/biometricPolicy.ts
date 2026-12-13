export const lockDelay = 60_000;

export function needsLock(leftAt: number | null, now: number) {
  return leftAt !== null && (now < leftAt || now - leftAt >= lockDelay);
}

export function nextScreen(preference: string | null, available: boolean, unlocked: boolean) {
  if (preference === 'enabled') return unlocked ? 'ready' : 'locked';
  if (preference === 'skip' || !available) return 'ready';
  return 'offer';
}

export function biometricLabel(ios: boolean, face: boolean, finger: boolean) {
  if (ios) return face ? 'Face ID' : 'Touch ID';
  if (finger && !face) return 'fingerprint';
  if (face && !finger) return 'face unlock';
  return 'biometrics';
}
