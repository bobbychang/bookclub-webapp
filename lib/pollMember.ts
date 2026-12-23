import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';

export async function pollMember() {
  const { data: { user } } = await createClient(await cookies()).auth.getUser();
  if (!user) return null;
  const alias = await prisma.loginAlias.findUnique({ where: { loginId: user.id } });
  return prisma.profile.findUnique({
    where: { id: alias?.profileId ?? user.id },
    select: { id: true, displayName: true, isAdmin: true },
  });
}
