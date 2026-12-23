import { after, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { pollMember } from '@/lib/pollMember';
import { fetchBookMetadata } from '@/lib/books';
import { distinctTitles, resolveRound, type Poll } from '@/lib/store';

type Context = { params: Promise<{ code: string }> };
const fail = (error: string, status = 409) => NextResponse.json({ error }, { status });

export async function GET(_: Request, { params }: Context) {
  const code = (await params).code.toUpperCase();
  const row = await prisma.bookPoll.findUnique({ where: { code } });
  return row ? NextResponse.json(row.data) : fail('Poll not found.', 404);
}

async function promote(tx: Prisma.TransactionClient, title: string) {
  await tx.book.updateMany({
    where: { status: 'NEXT' }, data: { status: 'COMPLETED', completedAt: new Date() },
  });
  const book = await tx.book.findFirst({ where: { title: { equals: title, mode: 'insensitive' } } });
  const data = { status: 'NEXT' as const, selectedAt: new Date(), completedAt: null };
  if (book) return tx.book.update({ where: { id: book.id }, data });
  return tx.book.create({ data: { title, ...data } });
}

async function change(request: Request, { params }: Context) {
  const member = await pollMember();
  if (!member?.displayName) return fail('Sign in and set your display name first.', 401);
  const admin = request.method === 'PATCH';
  if (admin && !member.isAdmin) return fail('Only the host can advance the poll.', 403);
  const body = await request.json().catch(() => null);
  if (!body) return fail('Refresh the poll and try again.', 400);
  const code = (await params).code.toUpperCase();
  const name = member.displayName;
  const result = await prisma.$transaction(async tx => {
    // Lock before reading. Every writer sees the preceding committed submission.
    const [row] = await tx.$queryRaw<{ data: Poll }[]>`
      SELECT data FROM bookclub_book_polls WHERE code = ${code} FOR UPDATE
    `;
    if (!row) return fail('This poll is no longer available.', 404);
    const poll = row.data;
    if (poll.status === 'finished' || body.phase !== poll.status || body.round !== poll.rounds.length) {
      return fail('The round changed. Check the latest options and try again.');
    }
    let enrich: { id: string; title: string } | undefined;
    if (admin) {
      if (poll.status === 'nominating') {
        poll.options = distinctTitles(poll);
        if (poll.options.length < 2) return fail('Nominate at least two different books to start voting.');
        poll.status = 'voting';
      } else {
        if (!Object.keys(poll.rounds[poll.rounds.length - 1].votes).length) return fail('Wait for a vote first.');
        resolveRound(poll);
        if (poll.winner) {
          const winner = await promote(tx, poll.winner);
          if (!winner.author || !winner.coverUrl) enrich = winner;
        }
      }
    } else {
      poll.names ??= {};
      poll.names[member.id] = name;
      if (poll.status === 'nominating' && body.action === 'nominate') {
        let title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
        if (body.skip !== true) {
          if (!title || title.length > 300) return fail('Enter a title of 1–300 characters.', 400);
          const existing = await tx.book.findFirst({ where: { title: { equals: title, mode: 'insensitive' } } });
          if (existing) title = existing.title;
          else enrich = await tx.book.create({
            data: { title, status: 'FUTURE_SUGGESTION', recommenderId: member.id },
          });
        }
        poll.nominations[member.id] = { title: body.skip === true ? null : title };
      } else if (poll.status === 'voting' && body.action === 'vote' && poll.options.includes(body.option)) {
        poll.rounds[poll.rounds.length - 1].votes[member.id] = body.option;
      } else return fail('That choice is unavailable. Refresh and try again.', 400);
    }
    await tx.bookPoll.update({ where: { code }, data: { data: poll } });
    return { poll, enrich };
  });
  if (result instanceof Response) return result;
  const { poll, enrich } = result;
  // External lookups must never block other voters or roll back a saved choice.
  if (enrich) after(async () => {
    const { author, coverUrl } = await fetchBookMetadata(enrich.title);
    const { id, title } = enrich;
    if (author) await prisma.book.updateMany({ where: { id, title, author: null }, data: { author } });
    if (coverUrl) await prisma.book.updateMany({ where: { id, title, coverUrl: null }, data: { coverUrl } });
  });
  return NextResponse.json(poll);
}

export { change as POST, change as PATCH };

export async function DELETE(_: Request, { params }: Context) {
  if (!(await pollMember())?.isAdmin) return fail('Only the host can reset a poll.', 403);
  const code = (await params).code.toUpperCase();
  const deleted = await prisma.bookPoll.deleteMany({ where: { code } });
  return deleted.count ? NextResponse.json({ success: true }) : fail('Poll not found.', 404);
}
