import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSignInGoogle, isAllowedAdmin, isSameOrigin, isValidAdminOrigin } from '../src/lib/admin-policy.ts';

test('sign-in requires a verified Google email on the allowlist', () => {
  const allowed = 'owner@example.com';
  assert.equal(canSignInGoogle('google', allowed, true, allowed), true);
  assert.equal(canSignInGoogle('other-provider', allowed, true, allowed), false);
  for (const verified of [false, undefined, 'true']) {
    assert.equal(canSignInGoogle('google', allowed, verified, allowed), false);
  }
  assert.equal(canSignInGoogle('google', 'stranger@example.com', true, allowed), false);
  assert.equal(canSignInGoogle('google', allowed, true, undefined), false);
});

test('admin allowlist defaults to deny and matches complete normalized emails', () => {
  assert.equal(isAllowedAdmin('owner@example.com', undefined), false);
  assert.equal(isAllowedAdmin('', ','), false);
  assert.equal(isAllowedAdmin(null, 'owner@example.com'), false);
  assert.equal(isAllowedAdmin('OWNER@example.com', ' friend@example.com, owner@example.com '), true);
  assert.equal(isAllowedAdmin('not-owner@example.com', 'owner@example.com'), false);
  assert.equal(isAllowedAdmin('owner@example.com.attacker.test', 'owner@example.com'), false);
});

test('write origins must match scheme, hostname, and port', () => {
  assert.equal(isSameOrigin('https://poems.example', 'https://poems.example/admin'), true);
  for (const origin of [null, 'null', 'garbage', 'http://poems.example',
    'https://poems.example:444', 'https://poems.example.attacker.test']) {
    assert.equal(isSameOrigin(origin, 'https://poems.example'), false);
  }
});

test('the author workspace requires HTTPS outside loopback development', () => {
  assert.equal(isValidAdminOrigin('https://poetry.example'), true);
  assert.equal(isValidAdminOrigin('http://127.0.0.1:3000'), true);
  for (const value of [undefined, 'http://poetry.example', 'https://poetry.example/admin', 'https://poetry.example/?query=x']) {
    assert.equal(isValidAdminOrigin(value), false);
  }
});
