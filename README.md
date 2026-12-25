# Valencia Bookclub Webapp

Canonical documentation for humans and AI agents working on this project.

## Purpose

Valencia Bookclub Webapp is a Next.js app for running a small book club. It shows the current book, lets members manage their identity, collects community book recommendations, runs book-selection polls, and schedules the next meeting.

When functionality changes, update this file in the same pull request or commit. Capture the intent of the behavior, not only the implementation details, so future humans and AI agents can understand why the feature exists.

## Current Functionality

### Home Page
- If identity loading stalls for 15 seconds, members can retry. Browser failures produce a diagnostic code.
- Link previews read the current NEXT book title, author, and cover on each request.

- Shows the club name from `BOOKCLUB_NAME`.
- Shows the current next book title, author, and cover image.
- Loads the current book from the `bookclub_books` table where `status = NEXT`.
- If no next book exists, show placeholder text, "Next book under selection", without creating a default book record.
- Shows identity controls, scheduling, book selection, recommendations, and previous books on one main page.

### Authentication and Profiles
- Linked email logins share one name, response history, and recommendation list. Reminders go to the primary address.

- Uses Supabase Auth email magic links in normal mode.
- Uses `NEXT_PUBLIC_DEV_MODE=true` to enable an instant email login bypass for development and testing.
- Stores user profile data in the app-specific `bookclub_profiles` table.
- Requires a display name before a member can recommend books, nominate books, vote in polls, mark availability, or RSVP.
- Assumes every row in `bookclub_profiles` belongs to a bookclub member.
- Treats the current host/admin as `rchang915@gmail.com` when creating or updating a profile.
- Admin-only API routes verify `bookclub_profiles.isAdmin`.

### Scheduling

Scheduling uses persistent Supabase/PostgreSQL tables.

- If no scheduling poll exists, members see that the host is choosing dates.
- Admins can start a scheduling round.
- Admins choose proposed dates with a calendar.
- Submitting proposed dates moves the scheduling poll to `VOTING`.
- Members mark each proposed date as `YES`, `MAYBE`, or `NO`.
- Group Responses shows one row per voter, date columns, and yes totals. Narrow screens split dates across tables.
- Admins can finalize one date.
- A finalized poll shows the confirmed date, location, and guest list.
- Admins can add or edit the finalized location.
- Members can continue to RSVP `YES`, `MAYBE`, or `NO` for the finalized date.
- Admins can start a new scheduling round after one is finalized.
- During voting, admins see which members have not yet responded (by display name) and can send them a reminder email via Resend.

### Book club hosts and meeting history

- Signed-in members can see the scheduled host, previous meetings, and year and all-time counts for each member. Hosting grants no admin privileges.
- Admins can save a past meeting with any one of a date, host, location or previous book. The missing details filter finds entries missing a date, host, book, or recommender. Location is optional.
- In Past book clubs, Link meeting can start a new entry or attach a title to an existing meeting. Several books can share a meeting. Each completed book record links to at most one meeting. Unlink a book before deleting it.
- An undated entry is explicitly historical. With a known host it earns one all-time credit. Annual credit requires a known date. Future and same-day meetings count after the Pacific calendar day ends. Unassigned meetings earn no credit.
- If an undated entry turns out to match a recorded date, confirm Combine details to keep the scheduled or dated entry, its existing links and the additional books. Resolve conflicting host or location details first.
- Confirmed dates and upcoming locations follow scheduling. Book completion timestamps are independent. No host or book links are inferred. Removing a manual entry keeps its books in Past book clubs.

### Book Recommendations and History

- Members with display names can recommend future books.
- Recommendations are stored as `bookclub_books` rows with `status = FUTURE_SUGGESTION`.
- Book metadata is looked up from OpenLibrary by title.
- If OpenLibrary metadata is unavailable, the app still stores the title.
- The recommender or an admin can remove a recommendation.
- Admins can promote a recommendation to the next book.
- Promoting a new next book moves the existing next book to completed history.
- Admins can mark recommendations as read.
- Admins can manually add previous books with optional author, recommender, and completed date.
- Past book clubs groups books with their discussion date, host, and location. Each title shows its author and recommender. Expand a book to see its completion date or, as an admin, correct its recommender.
- The scoreboard below the history counts each current or completed book once for its recorded recommender, including titles without meeting dates. Unselected suggestions and unknown recommenders earn no credit. Re-selecting the same book record does not create a second credit. Searching history does not change the totals.

### Book Selection Polls

Book selection uses elimination rounds stored in PostgreSQL. Open home pages check for the active poll every three seconds and on focus.

- Admins can start a new book selection from the home page when no active poll exists.
- New polls receive a short random code and begin in the `nominating` phase.
- Members nominate a book by typing a title or choosing an existing recommendation from the datalist.
- Members can skip nomination.
- New nominations are also added to the recommendations table when possible.
- Admins start the voting phase after nominations.
- Voting options are the unique nominated titles.
- Voting requires two distinct, nonblank titles. Case and extra whitespace do not create extra choices.
- Members vote for one remaining option each round.
- Admins end a round, eliminating the lowest-vote option or options.
- If all remaining options tie, the app starts another round with the same options.
- When one option remains, the poll finishes and that option becomes the winner.
- The final round, previous book completion and winner promotion to `NEXT` commit together. Author and cover lookup runs afterward.
- Members see saved choices after the server confirms them. Failed requests show an error.

## Requirements

### User Requirements
- Diagnostics must exclude member details, raw errors, cookies and login URLs.
- Only the database operator can link verified member logins. Members can edit their shared display name.
- Newly fetched link previews must reflect the current selection without a redeploy.

- Users must be able to sign in with email.
- Users must be able to create or update a display name.
- Public page content should remain readable to guests.
- Actions that affect group state should require a signed-in profile with a display name.
- Admin-only actions must be limited to admin profiles.

### Scheduling Requirements

- Members must be able to see whether date selection is waiting on the host, open for availability, or finalized.
- Admins must be able to create a scheduling round, propose dates, finalize a date, and manage the final location.
- Members must be able to answer each proposed date with `YES`, `MAYBE`, or `NO`.
- Members must be able to compare availability and yes counts without horizontal scrolling while scheduling is open.
- After finalization, members must be able to RSVP for the final date.
- The final scheduling view must show the confirmed date, location if known, and grouped guest list.

### Hosting Requirements

- Only admins can change hosts. An upcoming assignment requires a finalized meeting date.
- Totals must follow the member profile across linked logins and use the meeting year. Roster changes and host corrections must be reflected without editing counters.
- Clearing an assignment preserves the meeting and book links. A manual record with no remaining details can be explicitly removed.

### Book Management Requirements

- Members must be able to recommend future books.
- Recommendations should include title, author when known, cover URL when known, recommender, and status.
- When no book has `NEXT` status, the app must show placeholder text instead of creating or displaying a default book.
- Admins must be able to choose the next book from recommendations.
- The previous next book should be preserved as a completed book when a new next book is selected.
- Admins must be able to record previous books manually.
- Members or admins must be able to delete recommendations they own or administer.

### Polling Requirements

- Admins must be able to start a book selection poll.
- Members must be able to nominate or skip.
- Admins must be able to open voting after nominations.
- Members must be able to vote once per active round, with later votes replacing their prior choice in that round.
- Admins must be able to resolve rounds until a winner remains.
- The winning title should become the next book.
- Simultaneous submissions must preserve every member’s latest accepted choice. Linked logins share a vote. Late submissions cannot cross rounds.

## Technical Overview

### Stack

- Framework: Next.js App Router
- Language: TypeScript
- UI: React, Tailwind CSS v4, lucide-react icons
- Auth: Supabase Auth with `@supabase/ssr`
- Database: Supabase PostgreSQL via Prisma
- ORM: Prisma 6.2.1
- Date UI: `react-day-picker`
- Email: Resend, sending from `noreply@bobbychang.co`
- Tests: Playwright
- Deployment: Vercel 
- Version Control: github at `git@github.com:bobbychang/bookclub-webapp.git`

### Important Paths

- `app/page.tsx`: Main book club page.
- `app/poll/[code]/page.tsx`: Book-selection poll UI.
- `components/Auth/*`: Email login, profile setup, profile widget, auth wrapper.
- `components/Scheduling/*`: Date proposal, availability, RSVP, and availability grid UI.
- `components/Recommendations.tsx`: Recommendations and manual book entry.
- `components/History.tsx` and `components/Hosting.tsx` display the searchable meeting history, admin editors and scoreboard.
- `app/api/books/route.ts`: Book CRUD and status transitions.
- `app/api/recommendations/route.ts`: Recommendation-specific API.
- `app/api/polls/*`: Host-only creation, advancement and reset. Each mutation locks the poll row before reading its JSON.
- `app/api/admin/scheduling/*`: Admin scheduling mutation routes.
- `prisma/schema.prisma`: Database models and table mappings.
- `lib/books.ts`: OpenLibrary metadata lookup and default cover handling.
- `lib/routes.ts`: Base path helpers for `/bookclub` deployments.

### Data Model

Prisma models map to these database tables:

- `Profile` maps to `bookclub_profiles`.
- `BookPoll` maps to `bookclub_book_polls`. Its JSON uses profile IDs for votes and nominations and a names map for display.
- `Meeting` maps to `bookclub_meetings` with a stable UUID, nullable unique date, optional host, location and schedule link. The version prevents stale edits.
- `MeetingBook` maps to `bookclub_meeting_books` with one row per linked book.
- `SchedulingPoll` maps to `bookclub_scheduling_polls`.
- `ProposedDate` maps to `bookclub_proposed_dates`.
- `Availability` maps to `bookclub_availabilities`.
- `Book` maps to `bookclub_books`.

Book status values:

- `FUTURE_SUGGESTION`: Recommended for future selection.
- `NEXT`: Current next book.
- `COMPLETED`: Previously read book.

Scheduling status values used by the app:

- `IDLE`: No active scheduling work.
- `PROPOSING`: Admin is choosing dates.
- `VOTING`: Members are marking availability.
- `FINALIZED`: Date has been selected.

## Database Safety Rules

This project shares one Supabase/PostgreSQL backend with other personal projects. Database isolation is critical.

- Every bookclub-specific table, view, function, trigger, migration, and query target must use the `bookclub_` prefix.
- All app functionality must read and write only `bookclub_*` tables, plus Supabase's managed `auth.users` table through supported Auth APIs.
- Profiles are no longer shared between apps. Use `bookclub_profiles` for all profile reads, writes, and foreign keys.
- Authentication uses Supabase's global `auth.users` table.
- Foreign keys for bookclub data should target `bookclub_profiles` when they reference users.
- Row Level Security should be enabled for `bookclub_*` tables exposed to browser clients. Policies should restrict mutations to the signed-in user's own profile/rows or to admin users, while allowing read access only where the product requires it.
- Do not query, alter, drop, or infer ownership of another project's prefixed tables.
- Review SQL and Prisma migrations for prefix safety before running them.
- Prefer additive migrations and targeted updates over destructive schema changes.

## Environment Variables

Common variables used by the app:

```bash
DATABASE_URL=
DIRECT_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_DEV_MODE=false
NEXT_PUBLIC_BASE_PATH=
RESEND_API_KEY=
```

Notes:

- Prisma uses `DATABASE_URL`. When using the Supabase transaction pooler, include `pgbouncer=true` in the URL query string, for example `?sslmode=require&pgbouncer=true`.
- Schema pushes and direct database operations may require `DIRECT_URL`.
- Supabase pooler connections commonly use port `6543` with `sslmode=require`.
- Direct Supabase connections commonly use port `5432`.
- Set `NEXT_PUBLIC_BASE_PATH=/bookclub` when serving the app under that path.
- `NEXT_PUBLIC_DEV_MODE=true` enables instant login and should be handled carefully if pointed at production data.
- `RESEND_API_KEY` is required for scheduling reminder emails. The Resend account is registered under `bobbychang.co` and sends from `noreply@bobbychang.co`. Do not add `bookclub.bobbychang.co` as a Resend domain — the account is on the free plan which allows one domain.

## Local Development

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

Build:

```bash
npm run build
```

Lint:

```bash
npm run lint
```

### Host tracking setup

After the profile and login alias migrations, apply `bookclub_meetings.sql` as database owner before deploying the site. The transaction enables RLS, restricts direct browser access, transfers hosting history when login profiles merge, and clears assignments for canceled future dates. Prisma reads and writes via the authenticated `/api/hosting` route. The migration copies finalized dates and locations and keeps future changes in sync. Existing books and completion dates remain untouched. Run `npx prisma generate` and `npx playwright test tests/hosting.spec.ts`.

## Deployment Notes

- The app is deployed on Vercel at `https://bookclub-tau-fawn.vercel.app`.
- The public domain is `bookclub.bobbychang.co`.
- Manage production environment variables and deployment settings in Vercel.


## AI Agent Instructions

AI agents should keep this file as the canonical source of project intent.

- Before changing behavior, read this file and the relevant code.
- When adding, removing, or changing functionality, update the requirements and functionality sections in this file in the same change.
- Document the user-facing intent first, then implementation notes where they help future maintainers.
- Keep the documentation readable by both humans and AI agents: use clear headings, stable names, explicit status values, and concrete file paths.
- Preserve database isolation rules for every database-related change.
- Do not use unprefixed or other-project tables.
- When adding new persistent data, update `prisma/schema.prisma`, migration/setup notes, and this README together.
- When adding new routes that need the `/bookclub` base path, use `appPath()` or `apiPath()`.
- When adding admin functionality, enforce authorization server-side, not only in the UI.
- When using OpenLibrary or another external service, preserve graceful fallback behavior.
- If original requirements are ambiguous, infer from the codebase, document the assumption, and leave enough detail for the user to correct it.

## Known Gaps and Follow-Up Work

- A dedicated admin dashboard is still pending.
- Some scheduling writes happen directly from client components through Supabase; ensure Row Level Security policies continue to match the intended access model.

## Linking member logins

Apply `bookclub_login_aliases.sql` once after the profile, scheduling, book and book poll tables and their policies exist. Deploy the client before linking accounts. The mapping uses stable Supabase Auth IDs, so address changes or reused emails cannot claim a profile.

Verify both addresses belong to the same person. As database owner, look up the two existing non-admin profiles by email and run
`select public.bookclub_link_member('secondary-login-uuid', 'primary-login-uuid');`
with their IDs. The second profile keeps its name and reminder address. Both magic links continue to work. The operation transfers prior links, responses and recommendations and removes the redundant bookclub row. Conflicting dates or book poll references require manual review. Refresh open tabs after linking. Verify the mapping in `bookclub_login_aliases` and compare response counts before and after.

## Browser diagnostics

In Vercel Runtime Logs, search for `bookclub.client` and filter by the reported time. Codes in `lib/diagnostics.ts` distinguish session, login mapping, profile lookup, verification, rate limits, loading failures and JavaScript errors. For example, `auth.mapping.timeout` indicates the shared identity lookup was still pending after 15 seconds. Compare with Supabase Auth and API logs for the same time. Codes are anonymous, client supplied, and may be dropped or spoofed. They cannot prove which member encountered an error.

To send these same codes to Sentry instead, create a browser project, set the public `NEXT_PUBLIC_SENTRY_DSN` in Vercel and redeploy. The SDK loads only on a report. No session replay, automatic breadcrumbs, raw exception text, stack traces or user identifiers are sent. Each code is limited to once per 30 seconds per page.

### Poll regression tests

Run `npx playwright test tests/book-selection.spec.ts` for the round rules. To include the simultaneous submission test, use a disposable local build at `http://127.0.0.1:3312` with its own database, no active poll and six test profiles. Set `BOOKCLUB_POLL_TEST_SESSIONS` to a private folder outside the repo containing Playwright storage states `0.json` (host) through `5.json` (members). The test creates and resets a poll and may add recommendations. Never point this build at production.
