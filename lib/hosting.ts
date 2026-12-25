export type HostMember = { id: string; displayName: string };
export type MeetingBook = {
  id: string;
  title: string;
  author: string | null;
  status: 'NEXT' | 'COMPLETED' | 'FUTURE_SUGGESTION';
  recommenderId: string | null;
  completedAt: string | null;
};
export type HostMeeting = {
  id: string;
  version: number;
  date: string | null;
  hostId: string | null;
  location: string | null;
  scheduled: boolean;
  bookIds: string[];
};
export const blankMeeting: HostMeeting = {
  id: '', version: 0, date: null, hostId: null, location: null, scheduled: false, bookIds: [],
};
export type HostingData = {
  today: string;
  members: HostMember[];
  books: MeetingBook[];
  meetings: HostMeeting[];
};

const clubCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Poll dates are instants. Hosting records and HTML date inputs are calendar days.
export function clubDay(instant: Date) {
  return clubCalendar.format(instant);
}

export function parseDay(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return null;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value ? day : null;
}

export function scoreboard({ members, meetings, books, today }: HostingData) {
  const rows = members.map(member => ({ ...member, year: 0, all: 0, selected: 0 }));
  const hosts = new Map(rows.map(row => [row.id, row]));
  for (const { date, hostId } of meetings) {
    if (!hostId || (date && date >= today)) continue;
    const row = hosts.get(hostId);
    if (!row) continue;
    row.all++;
    if (date?.slice(0, 4) === today.slice(0, 4)) row.year++;
  }
  // Count each selected book once, even when it has no meeting or shares one.
  for (const book of books) {
    if (!book.recommenderId || book.status === 'FUTURE_SUGGESTION') continue;
    const member = hosts.get(book.recommenderId);
    if (member) member.selected++;
  }
  return rows.sort((a,b) => b.year - a.year || b.all - a.all || b.selected - a.selected || a.displayName.localeCompare(b.displayName));
}

export type HistoryBook = {
  status?: MeetingBook['status'];
  id: string;
  title: string;
  author?: string | null;
  completedAt?: string | null;
  recommenderId?: string | null;
  recommender?: { displayName?: string | null } | null;
};

export type HistoryEntry = {
  meeting: HostMeeting | null;
  books: HistoryBook[];
};

// Use explicit links only. Book completion times can differ from discussion dates.
export function historyEntries(data: HostingData | null, completed: HistoryBook[]): HistoryEntry[] {
  if (!data) return completed.map(book => ({ meeting: null, books: [book] }));
  const books = new Map(data.books.map(book => [book.id, book]));
  const entries: HistoryEntry[] = [];
  for (const meeting of data.meetings) {
    const linked: HistoryBook[] = [];
    for (const id of meeting.bookIds) {
      const book = books.get(id);
      if (book) linked.push(book);
      books.delete(id);
    }
    if (!meeting.date || meeting.date < data.today) entries.push({ meeting, books: linked });
  }
  for (const book of books.values()) {
    if (book.status === 'COMPLETED') entries.push({ meeting: null, books: [book] });
  }
  return entries;
}
