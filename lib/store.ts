export type Round = { votes: Record<string, string> };

export type Poll = {
  code: string;
  options: string[];
  eliminated: string[];
  rounds: Round[];
  status: 'nominating' | 'voting' | 'finished';
  nominations: Record<string, { title: string | null }>;
  names: Record<string, string>;
  winner: string | null;
};

export function distinctTitles(poll: Poll) {
  const titles = new Map<string, string>();
  for (const { title } of Object.values(poll.nominations)) {
    if (title && !titles.has(title.toLowerCase())) titles.set(title.toLowerCase(), title);
  }
  return Array.from(titles.values());
}

export function resolveRound(poll: Poll) {
  const votes = Object.values(poll.rounds[poll.rounds.length - 1].votes);
  const counts = poll.options.map(title => votes.filter(vote => vote === title).length);
  const min = Math.min(...counts);
  if (counts.some(count => count > min)) {
    poll.eliminated.push(...poll.options.filter((_, i) => counts[i] === min));
    poll.options = poll.options.filter((_, i) => counts[i] > min);
  }
  if (poll.options.length === 1) {
    poll.status = 'finished';
    poll.winner = poll.options[0];
  } else {
    poll.rounds.push({ votes: {} });
  }
}
