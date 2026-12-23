import { init, captureMessage } from '@sentry/browser';
import type { Diagnostic } from './diagnostics';

// Use only explicit reports. Automatic breadcrumbs and URL collection could
// include a magic link or a Supabase query containing a member ID.
init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  defaultIntegrations: false,
  dataCollection: { userInfo: false, cookies: false },
  sendClientReports: false,
  transportOptions: { fetchOptions: { referrerPolicy: 'no-referrer', credentials: 'omit' } },
  beforeSend: ({ event_id, timestamp, message, level }) => ({ type: undefined, event_id, timestamp, message, level }),
});

export function capture(event: Diagnostic) {
  captureMessage(event, 'error');
}
