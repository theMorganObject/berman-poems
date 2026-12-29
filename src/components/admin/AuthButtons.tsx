'use client';

import { signIn, signOut } from 'next-auth/react';

export function SignInButton() {
  return <button className='admin-primary' onClick={() => signIn('google', { callbackUrl: '/admin' })}>Sign in with Google</button>;
}

export function SignOutButton() {
  return <button className='admin-secondary' onClick={() => signOut({ callbackUrl: '/admin/login' })}>Sign out</button>;
}
