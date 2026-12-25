'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, House, Pencil, Trophy, X } from 'lucide-react';
import { apiPath } from '@/lib/routes';
import { blankMeeting, clubDay, scoreboard, type HostingData, type HostMeeting, type HostMember } from '@/lib/hosting';

const endpoint = apiPath('/api/hosting');
const dateLabel = (day: string | null) => !day ? 'Date unknown' : new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
});

type HostState = {
  data: HostingData | null;
  failed: boolean;
  reload: () => void;
  saved: (fresh: HostingData) => void;
  edit?: (meeting: HostMeeting) => void;
};
const HostingContext = createContext<HostState | null>(null);

export function HostingProvider({ children, profile }: {
  children: ReactNode;
  profile: { id: string; isAdmin: boolean } | null;
}) {
  const [data, setData] = useState<HostingData | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<HostMeeting | null>(null);
  const pending = useRef<AbortController | null>(null);
  const viewer = profile?.id;
  const reload = useCallback(async () => {
    if (!viewer) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const res = await fetch(endpoint, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error();
      const fresh = await res.json();
      if (!controller.signal.aborted) {
        setData(fresh);
        setFailed(false);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    }
  }, [viewer]);

  useEffect(() => {
    if (!viewer) return;
    const timer = setTimeout(reload, 0);
    window.addEventListener('focus', reload);
    const refresh = setInterval(() => { if (!document.hidden) void reload(); }, 60000);
    return () => {
      clearTimeout(timer);
      clearInterval(refresh);
      pending.current?.abort();
      window.removeEventListener('focus', reload);
    };
  }, [viewer, reload]);

  const saved = (fresh: HostingData) => {
    pending.current?.abort();
    setFailed(false);
    setData(fresh);
    setEditing(null);
  };
  const edit = profile?.isAdmin ? setEditing : undefined;
  return (
    <HostingContext.Provider value={viewer ? { data, failed, reload, edit, saved } : null}>
      {children}
      {edit && data && editing && (
        <HostEditor data={data} meeting={editing} close={() => setEditing(null)}
          saved={saved} />
      )}
    </HostingContext.Provider>
  );
}

export function memberName(members: HostMember[], id: string | null) {
  const member = members.find(m => m.id === id);
  if (!member) return 'Unassigned';
  const duplicate = members.some(m => m.id !== id && m.displayName === member.displayName);
  return duplicate ? member.displayName + ' · ' + member.id.slice(-4) : member.displayName;
}

export function ConfirmedHost({ finalDate }: { finalDate: string }) {
  const state = useContext(HostingContext);
  if (!state?.data) return null;
  const date = clubDay(new Date(finalDate));
  const meeting = state.data.meetings.find(m => m.date === date);
  if (!meeting) return null;
  return (
    <div className="flex items-center justify-center flex-wrap gap-2 text-sm font-semibold">
      <House size={17} className="text-primary" />
      {meeting.hostId ? 'Hosted by ' + memberName(state.data.members, meeting.hostId) : 'Host to be confirmed'}
      {state.edit && <button className="p-2 text-primary" aria-label="Edit meeting host" onClick={() => state.edit?.(meeting)}><Pencil size={16} /></button>}
    </div>
  );
}

export function OtherUpcomingHosts({ shownDate }: { shownDate?: string }) {
  const state = useHosting();
  if (!state?.data) return null;
  const { today, meetings, members } = state.data;
  const shown = shownDate && clubDay(new Date(shownDate));
  const upcoming = meetings.filter(m => m.date && m.date >= today && m.date !== shown).reverse();
  if (!upcoming.length) return null;
  return (
    <div className="space-y-2 text-sm">
      {upcoming.map(m => <div key={m.id} className="flex flex-wrap justify-center items-center gap-2">
        <span className="font-semibold">{dateLabel(m.date)}</span>
        {m.hostId ? 'Hosted by ' + memberName(members, m.hostId) : 'Host to be confirmed'}
        {state.edit && <button className="p-2 text-primary" aria-label={'Edit host for ' + dateLabel(m.date)}
          onClick={() => state.edit?.(m)}><Pencil size={16} /></button>}
      </div>)}
    </div>
  );
}

function meetingTitle(data: HostingData, meeting: HostMeeting) {
  return data.books.filter(b => meeting.bookIds.includes(b.id)).map(b => b.title).join(' · ');
}

export function useHosting() {
  return useContext(HostingContext);
}

function HostEditor({ meeting, data, close, saved }: {
  meeting: HostMeeting; data: HostingData; close: () => void; saved: (data: HostingData) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState(meeting);
  const [date, setDate] = useState(meeting.date ?? '');
  const [hostId, setHostId] = useState(meeting.hostId ?? '');
  const [location, setLocation] = useState(meeting.location ?? '');
  const [books, setBooks] = useState(meeting.bookIds);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fromBook = !meeting.id && meeting.bookIds.length > 0;
  const upcoming = Boolean(target.scheduled && target.date && target.date >= data.today);
  const other = date && data.meetings.find(m => m.date === date && m.id !== target.id);
  const combine = other && !target.date && date < data.today ? other : null;
  const linkedElsewhere = new Set(data.meetings.filter(m => m.id !== target.id).flatMap(m => m.bookIds));
  const choices = data.books.filter(book => (book.status === 'COMPLETED' || target.bookIds.includes(book.id)) && !linkedElsewhere.has(book.id)
    && (books.includes(book.id) || [book.title, book.author].some(s => s?.toLowerCase().includes(search.trim().toLowerCase()))));
  const input = 'block w-full min-w-0 mt-1 border border-border bg-background rounded-xl px-3 py-2.5 text-base font-normal';
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function chooseTarget(id: string) {
    const next = data.meetings.find(m => m.id === id) ?? blankMeeting;
    setTarget(next);
    setDate(next.date ?? '');
    setLocation(next.location ?? '');
    setHostId(next.hostId ?? '');
    setBooks(Array.from(new Set([...next.bookIds, ...meeting.bookIds])));
    setSearch('');
    setError('');
  }

  async function save(remove = false) {
    if (remove && !confirm('Remove this meeting and its hosting credit? All books will stay in Past book clubs.')) return;
    if (!remove && combine && !confirm('Combine these details with the existing meeting? This will count as one meeting.')) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(endpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: target.id, version: target.version, date: date || null,
          hostId: hostId || null, location: location.trim() || null, bookIds: books, remove,
          combine: combine && { id: combine.id, version: combine.version } }),
        signal: AbortSignal.timeout(15000),
      });
      const result = await res.json();
      if (res.ok) saved(result);
      else setError(result.error || 'Could not save this meeting.');
    } catch {
      setError('Could not confirm the change. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="meeting-heading" onCancel={e => busy ? e.preventDefault() : close()}
      className="m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-md rounded-3xl bg-background text-foreground shadow-2xl backdrop:bg-slate-950/50">
      <form onSubmit={e => { e.preventDefault(); void save(); }}>
        <div className="flex items-center justify-between px-5 pt-4">
          <h3 id="meeting-heading" className="font-bold text-xl">{fromBook ? 'Link meeting' : meeting.id ? 'Edit meeting' : 'Add past meeting'}</h3>
          <button type="button" aria-label="Close" onClick={close} disabled={busy} className="p-2"><X size={19} /></button>
        </div>
        <fieldset disabled={busy} className="px-5 space-y-3 text-sm min-w-0">
          {!upcoming && <p className="text-muted-foreground">Save what you know. You can fill in the rest later.</p>}
          {fromBook && <label className="block font-bold">Meeting for {meetingTitle(data, meeting)}
            <select className={input} value={target.id} onChange={e => chooseTarget(e.target.value)}>
              <option value="">New past meeting</option>
              {data.meetings.filter(m => !m.date || m.date < data.today).map(m =>
                <option key={m.id} value={m.id}>{[dateLabel(m.date), meetingTitle(data,m), m.hostId && memberName(data.members,m.hostId), m.location].filter(Boolean).join(' · ')}</option>)}
            </select>
          </label>}
          {target.scheduled ? <p className="flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-primary" />{dateLabel(target.date)}</p> :
            <label className="block font-semibold">Meeting date
              <input type="date" value={date} max={data.today} onChange={e => setDate(e.target.value)} className={input} />
            </label>}
          {combine ? <div className="p-3 rounded-xl bg-primary/5 text-sm">
            <b>Meeting already recorded</b>
            <p>{[meetingTitle(data, combine), combine.hostId && memberName(data.members, combine.hostId), combine.location].filter(Boolean).join(' · ')}</p>
            <p>Combine the details to keep one meeting and one hosting credit.</p>
          </div> : other && <p className="text-amber-800 dark:text-amber-300">That date already has a meeting. {fromBook ? 'Choose it above.' : 'Edit it in Past book clubs.'}</p>}
          <label className="block font-semibold">Host
            <select value={hostId} onChange={e => setHostId(e.target.value)} className={input}>
              <option value="">{upcoming ? 'To be confirmed' : 'Unknown'}</option>
              {data.members.map(m => <option key={m.id} value={m.id}>{memberName(data.members, m.id)}</option>)}
            </select>
          </label>
          {upcoming ? <p className="text-muted-foreground">Hosting credit starts the day after the meeting. Link books then.</p> : <>
            <label className="block font-semibold">Location
              <input type="text" placeholder="Where did you meet?" maxLength={200} value={location}
                onChange={e => setLocation(e.target.value)} className={input} />
            </label>
            <fieldset className="min-w-0">
              <legend className="font-semibold">Books discussed <span className="text-primary">· {books.length} selected</span></legend>
              <input type="search" aria-label="Search previous books" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search previous books" className={input} />
              <div className="max-h-40 overflow-auto divide-y divide-border">
                {choices.map(b => <label key={b.id} className="flex gap-3 items-center cursor-pointer py-2">
                  <input type="checkbox" disabled={Boolean(combine && target.bookIds.includes(b.id))} className="size-5 accent-primary shrink-0" checked={books.includes(b.id)}
                    onChange={e => setBooks(e.target.checked ? [...books,b.id] : books.filter(id => id !== b.id))} />
                  <span className="font-semibold wrap-anywhere">{b.title}{b.author && <span className="block text-xs font-normal text-muted-foreground">{b.author}</span>}</span>
                </label>)}
                {!choices.length && <p className="py-2 text-muted-foreground">No matching unlinked books. You can add books later.</p>}
              </div>
            </fieldset>
            {!date && hostId && <p className="text-muted-foreground">Without a date, this counts toward all-time hosting only.</p>}
          </>}
        </fieldset>
        <div className="sticky bottom-0 bg-background px-5 pb-4 pt-3">
          {error && <p role="alert" className="text-red-600 text-sm mb-2">{error}</p>}
          <button disabled={busy || Boolean(other && !combine) || (!date && !location.trim() && !hostId && !books.length)}
            className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50">
            {busy ? 'Saving…' : combine ? 'Combine details' : upcoming ? 'Save host' : 'Save meeting'}
          </button>
          {meeting.id && !meeting.scheduled && <button type="button" onClick={() => save(true)} disabled={busy}
            className="w-full pt-3 text-sm text-red-600">Remove meeting</button>}
        </div>
      </form>
    </dialog>
  );
}

export function Scoreboard() {
  const data = useHosting()?.data;
  if (!data) return null;
  const year = data.today.slice(0, 4);
  return (
    <section aria-label="Scoreboard" className="border border-border rounded-3xl bg-background shadow-sm p-5 sm:p-6 space-y-4">
      <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
        <Trophy size={21} className="text-primary" />Scoreboard
      </h2>
      <table aria-label="Meetings hosted and books selected per member" className="w-full table-fixed text-sm tabular-nums">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th scope="col" className="pb-2 text-left align-bottom">Member</th>
            <th scope="col" className="w-[22%] pb-2">Hosted<br />{year}</th>
            <th scope="col" className="w-[22%] pb-2">Hosted<br />all time</th>
            <th scope="col" className="w-[24%] pb-2">Books<br />selected</th>
          </tr>
        </thead>
        <tbody className="text-center">
          {scoreboard(data).map(row => <tr key={row.id} className="border-t border-border/70">
            <th scope="row" className="py-3 text-left font-semibold wrap-anywhere">{memberName(data.members, row.id)}</th>
            <td className="text-primary font-bold">{row.year}</td><td className="font-semibold">{row.all}</td>
            <td className="font-bold">{row.selected}</td>
          </tr>)}
        </tbody>
      </table>
      <p className="text-xs leading-5 text-muted-foreground">Each meeting counts once. Undated meetings count toward all-time hosting only.
        Books selected includes the current book and all past picks with a known recommender.
      </p>
    </section>
  );
}
