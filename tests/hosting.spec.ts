import { test, expect } from '@playwright/test';
import { clubDay, historyEntries, scoreboard, blankMeeting, parseDay } from '../lib/hosting';

test('calendar year and meeting days use Pacific time across DST and New Year', () => {
  expect(clubDay(new Date('2027-01-01T07:59:59Z'))).toBe('2026-12-31');
  expect(clubDay(new Date('2027-01-01T08:00:00Z'))).toBe('2027-01-01');
  expect(clubDay(new Date('2026-06-06T07:00:00Z'))).toBe('2026-06-06');
  expect(parseDay('2024-02-29')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  for (const bad of ['2026-02-29', '2026-04-31', '2026-1-1', null, 0]) expect(parseDay(bad)).toBeNull();
});

test('zero hosts and namesakes stay separate, future dates count only after the meeting', () => {
  const members = ['a','b','c'].map(id => ({ id, displayName: 'Sam' }));
  const meetings = [
    { date: '2025-12-31', hostId: 'a' },
    { date: '2026-02-01', hostId: null },
    { date: '2026-12-30', hostId: 'b' },
    { date: '2026-12-31', hostId: 'a' },
    { date: '2027-01-01', hostId: 'a' },
  ];
  const totals = (today: string) => scoreboard({ members, meetings: meetings.map(m => ({ ...blankMeeting, ...m })), books: [], today }).map(r => [r.id, r.year, r.all]);
  expect(totals('2026-12-31')).toEqual([['b',1,1],['a',0,1],['c',0,0]]);
  expect(totals('2027-01-02')).toEqual([['a',1,3],['b',0,1],['c',0,0]]);
});

test('partial history can be completed without double-counting books', () => {
  const meeting = { ...blankMeeting, bookIds: ['a', 'b'] };
  const count = (hostId: string | null, date: string | null) => {
    const [row] = scoreboard({ today: '2026-06-05', members: [{ id: 'x', displayName: 'Alex' }],
      books: [], meetings: [{ ...meeting, hostId, date }] });
    return [row.year, row.all];
  };
  expect(count(null, null)).toEqual([0, 0]);
  expect(count('x', null)).toEqual([0, 1]);
  expect(count('x', '2026-04-01')).toEqual([1, 1]);
  expect(count('x', '2025-04-01')).toEqual([0, 1]);
});

const book = (id: string, recommenderId: string | null, status: 'COMPLETED' | 'NEXT' | 'FUTURE_SUGGESTION' = 'COMPLETED') =>
  ({ id, title: id, recommenderId, status, author: null, completedAt: '2026-05-01T00:00:00.000Z' });

const sample = {
  today: '2026-10-01',
  members: ['a', 'b', 'c'].map(id => ({ id, displayName: 'Alex' })),
  books: [book('one', 'a'), book('two', 'b'), book('three', null), book('four', 'b'),
    book('current', 'a', 'NEXT'), book('idea', 'c', 'FUTURE_SUGGESTION')],
  meetings: [
    { ...blankMeeting, id: 'future', date: '2026-12-20', hostId: 'c' },
    { ...blankMeeting, id: 'shared', date: '2026-05-03', hostId: 'b', bookIds: ['one', 'two'] },
    { ...blankMeeting, id: 'no-books', date: '2025-04-01' },
    { ...blankMeeting, id: 'undated', hostId: 'c', bookIds: ['three'] },
  ],
};

test('history groups discussions, preserves incomplete records and never infers dates from completion', () => {
  const rows = historyEntries(sample, []);
  expect(rows.map(row => [row.meeting?.id, row.books.map(b => b.id)])).toEqual([
    ['shared', ['one', 'two']], ['no-books', []], ['undated', ['three']], [undefined, ['four']],
  ]);
  expect(rows[0].meeting?.date).toBe('2026-05-03');
  expect(rows[0].books.map(b => b.recommenderId)).toEqual(['a', 'b']);
  expect(historyEntries(null, [sample.books[0]])).toEqual([{ meeting: null, books: [sample.books[0]] }]);
});

test('selection credit follows the original profile, counts current and historical picks once, and ignores suggestions', () => {
  const scores = (books = sample.books) => scoreboard({ ...sample, books }).map(r => [r.id, r.year, r.all, r.selected]);
  expect(scores()).toEqual([['b', 1, 1, 2], ['c', 0, 1, 0], ['a', 0, 0, 2]]);
  expect(scores(sample.books.map(b => b.id === 'current' ? book('current', 'a') : b))).toEqual(scores());
  expect(scores(sample.books.map(b => b.id === 'three' ? book('three', 'c') : b))[1]).toEqual(['c', 0, 1, 1]);
});
