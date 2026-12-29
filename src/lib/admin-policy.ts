export function isAllowedAdmin(email: unknown, allowlist: string | undefined): boolean {
  if (typeof email !== 'string' || !email.trim()) return false;
  return (allowlist || '').split(',').map((value) => value.trim().toLowerCase())
    .filter(Boolean).includes(email.trim().toLowerCase());
}

export function canSignInGoogle(provider: unknown, email: unknown, verified: unknown, allowlist: string | undefined): boolean {
  return provider === 'google' && verified === true && isAllowedAdmin(email, allowlist);
}

export function isSameOrigin(origin: string | null, expected: string): boolean {
  try {
    return origin !== null && new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}
