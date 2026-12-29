'use client';

import { signIn, signOut } from 'next-auth/react';
import { useState } from 'react';
import { confirmDeskDeparture } from './desk-navigation';

export function SignInButton() {
  return <button type="button" className="button primary" onClick={() => signIn('google', { callbackUrl: '/admin' })}>Sign in with Google</button>;
}

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function leave() {
    if (pending || !confirmDeskDeparture()) return;
    setPending(true);
    setError(false);
    try {
      const result = await signOut({ callbackUrl: '/admin/login', redirect: false });
      window.dispatchEvent(new Event('desk-departure'));
      location.assign(result.url);
    } catch {
      setPending(false);
      setError(true);
    }
  }
  return <><button type="button" className="button secondary" disabled={pending} onClick={leave}>
    {pending ? 'Signing out…' : 'Sign out'}</button>{error && <span role="alert">Unable to sign out. Try again.</span>}</>;
}
