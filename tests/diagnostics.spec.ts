import { expect, test } from '@playwright/test';
import { POST } from '../app/api/client-error/route';

test('only same-site bodyless reports with known codes reach the log', () => {
  function send(code: string, body?: string, site = 'same-origin') {
    return POST(new Request('https://example.org/api/client-error', {
      method: 'POST',
      headers: { 'x-bookclub-event': code, 'sec-fetch-site': site },
      body,
    })).status;
  }
  expect(send('auth.profile.timeout')).toBe(204);
  expect(send('unknown')).toBe(400);
  expect(send('js.error', 'private')).toBe(400);
  expect(send('js.type', undefined, 'cross-site')).toBe(400);
});
