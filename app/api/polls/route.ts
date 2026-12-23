import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { pollMember } from '@/lib/pollMember';
import type { Poll } from '@/lib/store';

function active(db: Prisma.TransactionClient) {
  return db.bookPoll.findFirst({
    where: { OR: ['nominating', 'voting'].map(status => ({ data: { path: ['status'], equals: status } })) },
    select: { code: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function POST() {
  if (!(await pollMember())?.isAdmin) {
    return NextResponse.json({ error: 'Only the host can start a poll.' }, { status: 403 });
  }
  const result = await prisma.$transaction(async tx => {
    // Two host tabs starting at once should join the same poll.
    await tx.$executeRaw`LOCK TABLE "bookclub_book_polls" IN SHARE ROW EXCLUSIVE MODE`;
    const existing = await active(tx);
    if (existing) return existing;
    const code = crypto.randomUUID().slice(0, 6).toUpperCase();
    const data: Poll = {
      code, options: [], eliminated: [], rounds: [{ votes: {} }],
      status: 'nominating', nominations: {}, names: {}, winner: null,
    };
    return tx.bookPoll.create({ data: { code, data }, select: { code: true } });
  });
  return NextResponse.json(result);
}

export async function GET() {
  return NextResponse.json({ activeCode: (await active(prisma))?.code ?? null });
}
