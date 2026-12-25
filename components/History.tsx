'use client';

import { useState, type ReactNode } from 'react';
import { BookOpen, CalendarDays, ChevronDown, House, MapPin, Pencil, Plus, Search } from 'lucide-react';
import { blankMeeting, historyEntries, type HistoryBook, type HistoryEntry, type HostingData } from '@/lib/hosting';
import { apiPath } from '@/lib/routes';
import { memberName, useHosting } from './Hosting';

function incomplete(entry: HistoryEntry) {
  return !entry.meeting?.date || !entry.meeting.hostId || !entry.books.length || entry.books.some(b => !b.recommenderId);
}

function DiscussionDate({ date }: { date?: string | null }) {
  if (!date) return <div aria-label="Date unknown" className="text-muted-foreground text-center text-xs">
    <CalendarDays className="mx-auto mb-1" size={20} />No date
  </div>;
  const [year, month, day] = date.split('-');
  return (
    <time dateTime={date} className="block text-center rounded-xl border border-border overflow-hidden">
      <span className="block py-1 text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary">
        {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month)-1]}
      </span>
      <span className="block text-xl leading-6 font-bold pt-0.5">{Number(day)}</span>
      <span className="block text-[11px] pb-1 text-muted-foreground">{year}</span>
    </time>
  );
}

function recommenderName(book: HistoryBook, data: HostingData | null) {
  return data && book.recommenderId ? memberName(data.members, book.recommenderId) : book.recommender?.displayName;
}

function EditRecommender({ book, data, saved }: {
  book: HistoryBook; data: HostingData; saved: (fresh: HostingData) => void;
}) {
  const [id, setId] = useState(book.recommenderId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    setSaving(true);
    setError('');
    try {
      const res = await fetch(apiPath('/api/hosting'), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: book.id, previousId: book.recommenderId, recommenderId: id || null }),
      });
      if (!res.ok) {
        setError((await res.json()).error);
        return;
      }
      saved(await res.json());
    } catch {
      setError('Could not save the recommender. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="my-2">
      <div className="flex items-center gap-2">
        <select aria-label={'Recommender for ' + book.title} className="min-w-0 flex-1 bg-background border border-border rounded-lg p-2 text-base text-foreground"
          value={id} onChange={e => setId(e.target.value)} disabled={saving}>
          <option value="">Unknown</option>
          {data.members.map(m => <option key={m.id} value={m.id}>{memberName(data.members, m.id)}</option>)}
        </select>
        <button type="button" className="p-2 font-bold text-sm text-primary disabled:opacity-50"
          disabled={saving || id === (book.recommenderId ?? '')} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </div>
  );
}

function BookInfo({ book, remove }: { book: HistoryBook; remove?: () => void }) {
  const hosting = useHosting();
  const name = recommenderName(book, hosting?.data ?? null);
  const canEdit = hosting?.edit && hosting.data && book.status === 'COMPLETED';
  const info = (
    <span className="min-w-0">
      <span className="block font-bold leading-5">{book.title}</span>
      {book.author && <span className="block text-sm text-muted-foreground">{book.author}</span>}
      <span className="block text-sm mt-1">{name ? <>Recommended by <b className="font-semibold">{name}</b></> : <span className="text-muted-foreground">Recommender unknown</span>}</span>
    </span>
  );
  if (!book.completedAt && !canEdit && !remove) return <div>{info}</div>;
  return (
    <details className="group">
      <summary className="flex gap-1 items-start cursor-pointer">
        {info}
        <ChevronDown size={15} aria-hidden className="mt-1 shrink-0 text-muted-foreground group-open:rotate-180" />
      </summary>
      <div className="mt-2 text-xs text-muted-foreground space-y-1">
        {canEdit && <EditRecommender key={book.recommenderId} book={book} data={hosting.data!} saved={hosting.saved} />}
        {book.completedAt && <p>Completed {new Date(book.completedAt).toLocaleDateString('en-US', {
          timeZone: book.completedAt.endsWith('T00:00:00.000Z') ? 'UTC' : 'America/Los_Angeles',
          month: 'short', day: 'numeric', year: 'numeric',
        })}</p>}
        {remove && <button className="py-2 text-red-600" onClick={remove}>Remove book</button>}
      </div>
    </details>
  );
}

export default function History({ completed, onRemove, children }: {
  completed: HistoryBook[]; onRemove: (id: string) => void; children: (onAdded: (title: string) => void) => ReactNode;
}) {
  const hosting = useHosting();
  const [query, setQuery] = useState('');
  const [partial, setPartial] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const data = hosting?.data ?? null;
  const edit = data ? hosting?.edit : undefined;
  const rows = historyEntries(data, completed);
  const missing = rows.filter(incomplete).length;
  const term = query.trim().toLowerCase();
  const filtered = rows.filter(entry => {
    if (edit && partial && !incomplete(entry)) return false;
    const { meeting, books } = entry;
    const fields = [meeting?.date, meeting?.location, meeting?.hostId && data && memberName(data.members, meeting.hostId),
      ...books.flatMap(b => [b.title, b.author, recommenderName(b, data)])];
    return fields.some(value => value?.toLowerCase().includes(term)) || !term;
  });
  const limit = 5;
  const visible = expanded ? filtered : filtered.slice(0, limit);
  return (
    <section aria-label="Past book clubs" className="p-4 sm:p-6 border border-border bg-background rounded-3xl shadow-sm">
      <h2 className="flex items-center gap-2 font-bold text-xl tracking-tight">
        <BookOpen size={21} className="text-primary shrink-0" />Past book clubs
      </h2>
      {hosting?.failed && <p role="alert" className="text-sm my-3">Couldn’t refresh meeting details. <button onClick={hosting.reload} className="underline">Retry</button></p>}
      {edit && <>
        <div className="flex items-center gap-2 text-sm font-semibold mt-4 mb-3">
          <button aria-label="Add past meeting" onClick={() => edit(blankMeeting)} className="rounded-xl flex gap-1 items-center justify-center flex-1 py-2.5 bg-primary text-primary-foreground">
            <Plus size={16} />Meeting
          </button>
          <button aria-label="Add previous book" onClick={() => setAdding(!adding)} aria-expanded={adding} className="rounded-xl flex gap-1 items-center justify-center flex-1 py-2.5 text-primary border border-border">
            <Plus size={16} />Book
          </button>
        </div>
        {adding && children(title => {
          setAdding(false);
          setQuery(title);
          setPartial(false);
          setExpanded(false);
        })}
      </>}
      <label className="flex items-center gap-2 text-muted-foreground mt-4 px-3 py-2 border border-border rounded-xl focus-within:ring-2 focus-within:ring-primary">
        <Search size={17} className="shrink-0" />
        <input type="search" aria-label="Search history" value={query}
          onChange={e => { setQuery(e.target.value); setExpanded(false); }}
          placeholder="Search books or people" className="w-full min-w-0 bg-transparent outline-none text-foreground" />
      </label>
      {edit && <label className="flex gap-2 items-center py-3 text-sm">
        <input type="checkbox" className="size-4 accent-primary" checked={partial}
          onChange={e => { setPartial(e.target.checked); setExpanded(false); }} />
        Missing details ({missing})
      </label>}
      <ul className="divide-y divide-border">
        {visible.map(({ meeting, books }) => (
          <li key={meeting?.id ?? 'book-' + books[0].id} className="relative py-4 flex gap-3 sm:gap-5">
            {data && <div className="shrink-0 w-12"><DiscussionDate date={meeting?.date} /></div>}
            <div className="min-w-0 flex-1 wrap-anywhere">
              <div className={edit && meeting ? 'space-y-3 pr-8' : 'space-y-3'}>
                {books.map(book => <BookInfo key={book.id} book={book} remove={edit && !meeting ? () => onRemove(book.id) : undefined} />)}
                {!books.length && <p className="text-sm italic text-muted-foreground">Books unknown</p>}
              </div>
              {meeting && data && <div className="mt-2 text-sm space-y-1">
                <div className="flex gap-2 items-center">
                  <House size={15} aria-hidden className="shrink-0 text-primary" />
                  {meeting.hostId ? 'Hosted by ' + memberName(data.members, meeting.hostId) : 'Host unknown'}
                </div>
                {meeting.location && <div className="flex items-center gap-2 text-muted-foreground">
                  <MapPin size={15} aria-hidden className="shrink-0" />{meeting.location}
                </div>}
              </div>}
              {!meeting && data && (edit ?
                <button onClick={() => edit({ ...blankMeeting, bookIds: [books[0].id] })} className="mt-1 text-sm text-primary font-semibold py-2">Link meeting</button>
                : <p className="text-muted-foreground text-sm mt-2">No meeting linked</p>)}
            </div>
            {edit && meeting && <button onClick={() => edit(meeting)} aria-label={`Edit meeting ${meeting.date ?? ''} ${books.map(b => b.title).join(', ')}`}
              className="absolute -right-2 top-1 p-3 text-primary"><Pencil size={16} /></button>}
          </li>
        ))}
      </ul>
      {!filtered.length && <p className="text-sm text-muted-foreground py-4">
        {term ? 'No matches found.' : partial ? 'No missing details.' : 'No previous books or meetings yet.'}
      </p>}
      {filtered.length > limit && <button className="block w-full border-t border-border pt-4 text-primary text-sm font-semibold"
        onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : `Show all ${filtered.length} entries`}</button>}
    </section>
  );
}
