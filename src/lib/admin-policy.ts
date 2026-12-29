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

export function isValidAdminOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash
      && (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)));
  } catch {
    return false;
  }
}
