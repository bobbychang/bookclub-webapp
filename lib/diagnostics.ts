import { apiPath } from './routes';

export const events = [
  'diagnostics.test', 'js.error', 'js.type', 'js.reference', 'js.rejection', 'js.chunk', 'react.render',
  'auth.initial.timeout', 'auth.session.timeout', 'auth.mapping.timeout', 'auth.profile.timeout',
  'auth.session.failed', 'auth.mapping.failed', 'auth.profile.failed',
  'auth.magic_link.failed', 'auth.magic_link.timeout', 'auth.magic_link.limited',
  'auth.verify.failed', 'settings.failed', 'polls.failed', 'schedule.failed',
] as const;
export type Diagnostic = typeof events[number];

const recent = new Map<Diagnostic, number>();

// Never pass raw exceptions, session contents, or the current URL to either sink.
export function report(event: Diagnostic) {
  if (typeof window === 'undefined' || !events.includes(event)) return;
  const now = Date.now();
  if (now - (recent.get(event) ?? 0) < 30000) return;
  recent.set(event, now);
  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    void import('./sentry').then(({ capture }) => capture(event)).catch(() => {});
    return;
  }
  void fetch(apiPath('/api/client-error'), {
    method: 'POST', headers: { 'X-Bookclub-Event': event },
    credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
  }).catch(() => {});
}
