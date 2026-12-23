import { expect, test } from '@playwright/test';
import { POST } from '../app/api/client-error/route';

test('only same-site bodyless reports with known codes reach the log', async () => {
  async function send(code: string, body?: string | Uint8Array<ArrayBuffer>, site = 'same-origin') {
    return (await POST(new Request('https://example.org/api/client-error', {
      method: 'POST',
      headers: { 'x-bookclub-event': code, 'sec-fetch-site': site },
      body,
    }))).status;
  }
  expect(await send('auth.profile.timeout')).toBe(204);
  expect(await send('diagnostics.test', new Uint8Array())).toBe(204);
  expect(await send('unknown')).toBe(400);
  expect(await send('js.error', 'private')).toBe(400);
  expect(await send('js.type', undefined, 'cross-site')).toBe(400);
});
