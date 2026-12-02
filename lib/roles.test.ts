import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayCallBackend, roleForPassword } from './roles.ts';
import { passwordStamp, sessionToken } from './session-password.ts';

const ENV = { AUTH_PASSWORD: 'owner-password', AUTH_GUEST_PASSWORD: 'guest-password', AUTH_SECRET: 's' };

test('the owner may make every backend call', () => {
  for (const [method, path] of [
    ['POST', 'chat'],
    ['DELETE', 'documents/doc_1'],
    ['POST', 'documents/move'],
    ['POST', 'extract'],
    ['POST', 'extract-from-urls'],
    ['POST', 'embed-batch'],
  ]) {
    assert.equal(mayCallBackend('owner', method, path), true, `${method} ${path}`);
  }
});

test('a guest may ask questions and see the document list', () => {
  assert.equal(mayCallBackend('guest', 'POST', 'chat'), true);
  assert.equal(mayCallBackend('guest', 'GET', 'documents'), true);
  assert.equal(mayCallBackend('guest', 'GET', 'diagnostics'), true);
  assert.equal(mayCallBackend('guest', 'get', 'health'), true);
});

test('a guest may not upload, move or delete documents', () => {
  for (const [method, path] of [
    ['DELETE', 'documents/doc_1'],
    ['POST', 'documents/move'],
    ['POST', 'extract'],
    ['POST', 'extract-from-urls'],
    ['POST', 'embed-batch'],
    ['GET', 'chat'],
    ['POST', 'documents'],
    ['POST', 'chat/../extract'],
  ]) {
    assert.equal(mayCallBackend('guest', method, path), false, `${method} ${path}`);
  }
});

test('a session without a known role may make no backend call', () => {
  assert.equal(mayCallBackend(undefined, 'POST', 'chat'), false);
  assert.equal(mayCallBackend('admin', 'GET', 'documents'), false);
});

test('each password signs in with its own role', () => {
  assert.equal(roleForPassword('owner-password', ENV), 'owner');
  assert.equal(roleForPassword('guest-password', ENV), 'guest');
  assert.equal(roleForPassword('wrong', ENV), null);
  assert.equal(roleForPassword('', ENV), null);
  assert.equal(roleForPassword(undefined, ENV), null);
});

test('without a guest password, only the owner signs in', () => {
  const env = { AUTH_PASSWORD: 'owner-password', AUTH_SECRET: 's' };
  assert.equal(roleForPassword('owner-password', env), 'owner');
  assert.equal(roleForPassword('guest-password', env), null);
  assert.equal(roleForPassword('', { ...env, AUTH_GUEST_PASSWORD: '' }), null);
});

test('a guest password equal to the owner password signs in as the owner', () => {
  const env = { ...ENV, AUTH_GUEST_PASSWORD: 'owner-password' };
  assert.equal(roleForPassword('owner-password', env), 'owner');
});

test('a guest session keeps its role while both passwords are unchanged', () => {
  const signedIn = sessionToken({ sub: 'guest' }, { signingIn: true, role: 'guest' }, ENV);
  assert.equal(signedIn?.role, 'guest');
  assert.deepEqual(sessionToken(signedIn!, { signingIn: false }, ENV), signedIn);
});

test("a guest session's stamp differs from the owner's", () => {
  const guest = sessionToken({ sub: 'guest' }, { signingIn: true, role: 'guest' }, ENV);
  assert.notEqual(guest?.passwordStamp, passwordStamp('owner-password', 's'));
  assert.notEqual(guest?.passwordStamp, passwordStamp('guest-password', 's'));
});

test('changing either password, or removing the guest one, signs guests out', () => {
  const signedIn = sessionToken({ sub: 'guest' }, { signingIn: true, role: 'guest' }, ENV);
  assert.ok(signedIn);
  for (const env of [
    { ...ENV, AUTH_GUEST_PASSWORD: 'new-guest-password' },
    { ...ENV, AUTH_PASSWORD: 'new-owner-password' },
    { AUTH_PASSWORD: 'owner-password', AUTH_SECRET: 's' },
  ]) {
    assert.equal(sessionToken(signedIn, { signingIn: false }, env), null);
  }
});

test('changing the guest password keeps the owner signed in', () => {
  const owner = sessionToken({ sub: 'user' }, { signingIn: true, role: 'owner' }, ENV);
  assert.ok(owner);
  const env = { ...ENV, AUTH_GUEST_PASSWORD: 'new-guest-password' };
  assert.equal(sessionToken(owner, { signingIn: false }, env)?.role, 'owner');
});

test('a guest token relabelled as owner is signed out', () => {
  const guest = sessionToken({ sub: 'guest' }, { signingIn: true, role: 'guest' }, ENV);
  assert.ok(guest);
  assert.equal(sessionToken({ ...guest, role: 'owner' }, { signingIn: false }, ENV), null);
});

test('a session from before roles existed stays an owner', () => {
  const stamp = passwordStamp('owner-password', 's');
  const legacy = { sub: 'user', passwordStamp: stamp };
  assert.equal(sessionToken(legacy, { signingIn: false }, ENV)?.role, 'owner');
});

test('a guest cannot sign in when no guest password is set', () => {
  const env = { AUTH_PASSWORD: 'owner-password', AUTH_SECRET: 's' };
  assert.equal(sessionToken({ sub: 'guest' }, { signingIn: true, role: 'guest' }, env), null);
});
