import { events } from '@/lib/diagnostics';

// Client reports are untrusted. Accept only a known event code and no body.
// Bound log volume per warm instance, including bursts from broken clients.
let windowStart = Date.now();
let count = 0;

export async function POST(request: Request) {
  const event = events.find(code => code === request.headers.get('x-bookclub-event'));
  if (!event || request.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response(null, { status: 400 });
  }
  // Vercel may provide a stream for a bodyless POST. Never buffer a payload.
  if (request.body) {
    const reader = request.body.getReader();
    let chunk = await reader.read();
    while (!chunk.done && !chunk.value.length) chunk = await reader.read();
    if (!chunk.done) {
      await reader.cancel();
      return new Response(null, { status: 400 });
    }
  }
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now();
    count = 0;
  }
  if (++count > 60) return new Response(null, { status: 429 });
  console.warn('bookclub.client', event);
  return new Response(null, { status: 204 });
}
