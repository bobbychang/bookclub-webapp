import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { pollMember } from '@/lib/pollMember';
import prisma from '@/lib/prisma';
import { clubDay, parseDay, type HostingData } from '@/lib/hosting';

const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const conflict = () => error('This meeting changed. Close the editor and refresh to see the latest details.', 409);

async function summary() {
  const [profiles, books, records] = await prisma.$transaction([
    prisma.profile.findMany({ select: { id: true, displayName: true }, orderBy: { displayName: 'asc' } }),
    prisma.book.findMany({
      where: { OR: [{ status: { in: ['COMPLETED', 'NEXT'] } }, { discussion: { isNot: null } }] },
      select: { id: true, title: true, author: true, status: true, recommenderId: true, completedAt: true },
      orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { title: 'asc' }],
    }),
    prisma.meeting.findMany({
      include: { books: { select: { bookId: true } } },
      orderBy: [{ meetingDate: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    }),
  ], { isolationLevel: 'RepeatableRead' });
  return NextResponse.json<HostingData>({
    today: clubDay(new Date()),
    books: books.map(book => ({ ...book, completedAt: book.completedAt?.toISOString() ?? null })),
    members: profiles.map(({ id, displayName }) => ({ id, displayName: displayName?.trim() || 'Unnamed member' })),
    meetings: records.map(({ id, version, meetingDate, hostId, pollId, location, books }) => ({
      id, version, date: meetingDate?.toISOString().slice(0, 10) ?? null,
      hostId, location, scheduled: Boolean(pollId), bookIds: books.map(link => link.bookId),
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function GET() {
  if (!await pollMember()) return error('Sign in to see hosting history.', 401);
  return summary();
}

// Correct historical attribution independently of the meeting and its other books.
export async function PATCH(request: Request) {
  if (!(await pollMember())?.isAdmin) return error('Only admins can change recommenders.', 403);
  const { bookId, previousId, recommenderId } = await request.json().catch(() => null) ?? {};
  if (typeof bookId !== 'string' || [previousId, recommenderId].some(id => id !== null && typeof id !== 'string')) {
    return error('Invalid book or member.');
  }
  if (recommenderId !== null && !await prisma.profile.findUnique({ where: { id: recommenderId } })) {
    return error('Unknown member.');
  }
  const result = await prisma.book.updateMany({
    where: { id: bookId, status: 'COMPLETED', recommenderId: previousId },
    data: { recommenderId },
  });
  if (!result.count) return error('The book changed. Refresh and try again.', 409);
  return summary();
}

export async function PUT(request: Request) {
  if (!(await pollMember())?.isAdmin) return error('Only admins can edit meetings.', 403);
  const body = await request.json().catch(() => null);
  if (!body) return error('Missing meeting details.');
  const { id, version, date, hostId, bookIds } = body;
  const meetingDate = parseDay(date);
  if (typeof id !== 'string' || (id && !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))
      || !Number.isInteger(version) || (date !== null && !meetingDate)
      || (hostId !== null && typeof hostId !== 'string')
      || (body.location !== null && typeof body.location !== 'string')
      || !Array.isArray(bookIds) || bookIds.some(b => typeof b !== 'string')
      || new Set(bookIds).size !== bookIds.length) return error('Invalid meeting details.');

  const location = body.location?.trim() || null;
  if (location && location.length > 200) return error('Use a shorter location.');
  const today = clubDay(new Date());
  try {
    const failure = await prisma.$transaction(async tx => {
      const existing = id ? await tx.meeting.findUnique({
        where: { id }, include: { books: true },
      }) : null;
      if (id && existing?.version !== version) return conflict();
      if (body.remove === true) {
        if (!existing || existing.pollId) return error('Only manually recorded meetings can be removed.');
        await tx.meeting.delete({ where: { id, version } });
        return;
      }
      if (!date && !hostId && !location && !bookIds.length) return error('Enter at least one detail.');
      if (existing?.pollId) {
        if (date !== existing.meetingDate?.toISOString().slice(0, 10)) return error('The date comes from scheduling.');
        if (date >= today && location !== existing.location) return error('Use Edit Location on the confirmed meeting.');
      } else if (date && date > today) return error('Confirm future dates through scheduling.');
      if (date && date >= today && bookIds.length) return error('Link previous books after the meeting.');
      if (hostId !== null && !await tx.profile.findUnique({ where: { id: hostId } })) return error('Unknown host.');
      const added = bookIds.filter(key => !existing?.books.some(link => link.bookId === key));
      if (added.length && await tx.book.count({ where: { id: { in: added }, status: 'COMPLETED' } }) !== added.length) {
        return error('Choose a completed book from Past book clubs.');
      }
      if (body.combine) {
        // Keep the dated record, including its schedule, even when the new information
        // was entered on a previously undated record. Both versions must still match.
        if (!meetingDate || date >= today || existing?.pollId || existing?.meetingDate) {
          return error('Only an undated past entry can be combined with a dated meeting.');
        }
        const other = await tx.meeting.findUnique({ where: { meetingDate } });
        if (!other || other.id !== body.combine.id || other.version !== body.combine.version) return conflict();
        if ((other.hostId && hostId && other.hostId !== hostId) ||
            (other.location && location && other.location !== location)) {
          return error('The host or location differs. Resolve the difference before combining.');
        }
        const retained = await tx.meeting.update({
          where: { id: other.id, version: other.version },
          data: { hostId: other.hostId ?? hostId, location: other.location ?? location, version: { increment: 1 } },
        });
        if (existing) {
          await tx.meetingBook.updateMany({ where: { meetingId: id }, data: { meetingId: retained.id } });
          await tx.meeting.delete({ where: { id, version } });
        }
        if (added.length) await tx.meetingBook.createMany({
          data: added.map(bookId => ({ meetingId: retained.id, bookId })),
        });
        return;
      }
      const data = { meetingDate, hostId, location };
      const row = existing
        ? await tx.meeting.update({ where: { id, version }, data: { ...data, version: { increment: 1 } } })
        : await tx.meeting.create({ data });
      await tx.meetingBook.deleteMany({ where: { meetingId: row.id, bookId: { notIn: bookIds } } });
      if (added.length) await tx.meetingBook.createMany({
        data: added.map(bookId => ({ meetingId: row.id, bookId })),
      });
    });
    if (failure) return failure;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') return error('That date or book is already linked. Edit the existing meeting instead.', 409);
      if (['P2025', 'P2003'].includes(e.code)) return conflict();
    }
    throw e;
  }
  return summary();
}
