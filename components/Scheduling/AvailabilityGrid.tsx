'use client';

import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Check, Minus, X } from 'lucide-react';

const votes = {
  YES: { label: 'Yes', Icon: Check, style: 'bg-green-100 text-green-800' },
  MAYBE: { label: 'Maybe', Icon: Minus, style: 'bg-amber-100 text-amber-800' },
  NO: { label: 'No', Icon: X, style: 'bg-red-100 text-red-700' },
};

type Status = keyof typeof votes;
type PollDate = {
  id: string;
  date: string;
  responses: {
    userId: string;
    user: { displayName: string } | null;
    status: Status;
  }[];
};

function Vote({ status }: { status?: Status }) {
  if (!status) return <span aria-hidden="true" className="text-muted-foreground">·</span>;
  const { Icon, style } = votes[status];
  return (
    <span className={`inline-flex size-6 items-center justify-center rounded-md align-middle ${style}`}>
      <Icon aria-hidden="true" size={15} strokeWidth={3} />
    </span>
  );
}

export default function AvailabilityGrid({ dates }: { dates: PollDate[] }) {
  const container = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(4);
  const members = new Map<string, string>();
  const columns = dates.map(date => {
    const responses = new Map<string, Status>();
    for (const { userId, user, status } of date.responses) {
      members.set(userId, user?.displayName || 'Member');
      responses.set(userId, status);
    }
    const yes = Array.from(responses.values()).filter(status => status === 'YES').length;
    return { id: date.id, date: new Date(date.date), responses, yes };
  });

  const hasVotes = members.size > 0;
  useEffect(() => {
    if (!container.current) return;
    const observer = new ResizeObserver(([entry]) => {
      // Reserve space for names, then allow 32px per stacked month/day.
      setCapacity(Math.max(1, Math.floor((entry.contentRect.width - 88) / 32)));
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [hasVotes]);

  if (!hasVotes) {
    return <p className="text-center text-muted-foreground italic text-sm py-4">No responses yet.</p>;
  }

  // Balance the tables so a single date doesn't end up on its own.
  const count = Math.ceil(columns.length / capacity);
  const groups = Array.from({ length: count }, (_, i) =>
    columns.slice(Math.ceil(i * columns.length / count), Math.ceil((i + 1) * columns.length / count))
  );

  return (
    <div ref={container} className="mt-8 space-y-4 pt-8 border-t border-border">
      <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-widest text-center">Group Responses</h3>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs">
        {Object.entries(votes).map(([status, { label }]) => (
          <span key={status} className="flex items-center gap-1">
            <Vote status={status as Status} /> {label}
          </span>
        ))}
        <span className="flex items-center gap-1"><Vote /> No vote</span>
      </div>
      {groups.map((group, index) => (
        <div key={group[0].id} className="rounded-xl ring-1 ring-border overflow-hidden">
          <table className="w-full table-fixed text-center text-sm tabular-nums">
            <caption className="sr-only">Group responses, table {index + 1} of {count}</caption>
            <thead className="bg-secondary">
              <tr>
                <th scope="col" className="w-[88px] pl-2 text-left text-xs">Member</th>
                {group.map(({ id, date }) => (
                  <th key={id} scope="col" className="py-2 leading-tight">
                    <span className="sr-only">{format(date, 'PPPP')}</span>
                    <span aria-hidden="true" className="block text-[10px] uppercase">{format(date, 'MMM')}</span>
                    <span aria-hidden="true">{format(date, 'd')}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from(members, ([id, name]) => (
                <tr key={id} className="border-t border-border/60">
                  <th scope="row" className="p-2 text-left text-xs font-semibold wrap-anywhere">{name}</th>
                  {group.map(column => {
                    const status = column.responses.get(id);
                    const label = status ? votes[status].label : 'No vote';
                    return (
                      <td key={column.id} title={label} className="py-1.5">
                        <span className="sr-only">{label}</span>
                        <Vote status={status} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-primary/10 font-bold text-primary">
              <tr>
                <th scope="row" className="p-2 text-left text-xs">Total yes</th>
                {group.map(column => <td key={column.id}>{column.yes}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
      ))}
    </div>
  );
}
