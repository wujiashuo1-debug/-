import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { secureSessionCookie } = await import('data:text/javascript;base64,' + Buffer.from(readFileSync(new URL('../lib/auth/cookie-policy.ts', import.meta.url))).toString('base64'));
process.env.NODE_ENV = 'production';
for (const [allow, origin, expected] of [
  ['', '', true], ['false', 'http://198.51.100.10', true],
  ['true', 'http://198.51.100.10', false],
  ['true', 'https://example.com', true], ['true', 'invalid', true],
  ['true', '', true],
]) {
  process.env.AUTH_ALLOW_HTTP = allow; process.env.APP_ORIGIN = origin;
  assert.equal(secureSessionCookie(), expected);
}
console.log('PASS: six production cookie configuration cases');
