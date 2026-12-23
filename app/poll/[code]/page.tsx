'use client';
import { useState, useEffect, use, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AuthContainer, { type AuthContextType } from '@/components/Auth/AuthContainer';
import { apiPath } from '@/lib/routes';
import { distinctTitles, type Poll } from '@/lib/store';

function PollView({ code, profile }: { code: string; profile: AuthContextType['profile'] }) {
  const [poll, setPoll] = useState<Poll | null>(null);
  const [nominationTitle, setNominationTitle] = useState('');
  const [recommendations, setRecommendations] = useState<{ id: string; title: string; author?: string }[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const router = useRouter();
  const path = apiPath(`/api/polls/${code}`);
  const isAdmin = profile?.isAdmin;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      const version = revision.current;
      try {
        const res = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (res.status === 404) {
          if (!stopped) {
            setLoadError('This poll no longer exists.');
            setPoll(null);
          }
          return;
        }
        if (!res.ok) throw new Error();
        const data: Poll = await res.json();
        if (stopped) return;
        if (version === revision.current) {
          setPoll(data);
          setLoadError('');
          if (data.status === 'finished') return;
        }
      } catch {
        if (!stopped) setLoadError('Connection interrupted. Retrying…');
      }
      if (!stopped) timer = setTimeout(refresh, 1000);
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, [path]);

  useEffect(() => {
    fetch(apiPath('/api/recommendations'))
      .then(res => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then(setRecommendations)
      .catch(() => setListFailed(true));
  }, []);

  if (!poll) return <div className="text-center mt-20 font-bold">{loadError || 'Loading Poll Data…'} <Link href="/">Home</Link></div>;

  const currentRoundIndex = poll.rounds.length - 1;
  const currentVotes = poll.rounds[currentRoundIndex].votes;
  const totalVotesThisRound = Object.keys(currentVotes).length;
  const myId = profile?.id ?? '';
  const ready = distinctTitles(poll).length >= 2;
  const phase = poll.status;

  async function submit(method: 'POST' | 'PATCH' | 'DELETE', values = {}) {
    if (busy) return;
    setBusy(true);
    setSaveError('');
    revision.current++;
    try {
      const res = await fetch(path, {
        method, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, phase, round: currentRoundIndex + 1 }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.error || 'Could not save. Please try again.');
        return;
      }
      if (method === 'DELETE') router.push('/');
      else {
        setPoll(data);
        setLoadError('');
        if (method === 'POST') setNominationTitle('');
      }
    } catch {
      setSaveError('Could not confirm your change. Check the latest results and try again.');
    } finally {
      revision.current++;
      setBusy(false);
    }
  }

  const handleNominate = (title: string | null) => submit('POST', { action: 'nominate', title, skip: title === null });
  const handleVote = (option: string) => submit('POST', { action: 'vote', option });
  const handleStartVoting = () => confirm('Close nominations and start voting?') && submit('PATCH');
  const handleEndRound = () => confirm('End this round and eliminate the lowest votes?') && submit('PATCH');
  const handleResetPoll = () => confirm('Delete this poll permanently?') && submit('DELETE');

  return (
    <div className="max-w-lg mx-auto mt-10 p-6 space-y-6 font-sans">
      <div className="flex flex-wrap gap-3 justify-between items-center border-b pb-4">
        <div className="flex items-center gap-3">
          <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors" title="Back to Home">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          </Link>
          <h1 className="text-2xl font-bold">Poll: {poll.code}</h1>
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            {poll.status === 'nominating' && (
              <button disabled={busy || !ready} onClick={handleStartVoting} className="disabled:opacity-50 bg-primary hover:opacity-90 text-primary-foreground px-4 py-2 rounded-lg font-semibold text-sm transition-colors">
                Start Voting Phase
              </button>
            )}
            {poll.status === 'voting' && (
              <>
                <span className="text-sm font-bold text-blue-800 bg-blue-100 px-3 py-2 rounded-lg">
                  Votes Cast: {totalVotesThisRound}
                </span>
                <button disabled={busy || !totalVotesThisRound} onClick={handleEndRound} className="disabled:opacity-50 bg-red-500 hover:bg-red-600 text-primary-foreground px-4 py-2 rounded-lg font-semibold text-sm transition-colors">
                  End Round {currentRoundIndex + 1}
                </button>
              </>
            )}
            <button disabled={busy} onClick={handleResetPoll} className="border border-red-300 text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg font-semibold text-sm transition-colors" title="Delete this poll">
              Reset Poll
            </button>
          </div>
        )}
      </div>

      {isAdmin && phase === 'nominating' && !ready && <p className="text-sm">Voting opens once two different books are nominated.</p>}
      {loadError && <p role="alert">{loadError}</p>}
      {saveError && <p role="alert" className="text-red-600">{saveError}</p>}
      {busy && <p role="status">Saving…</p>}
      {poll.status === 'finished' ? (
        <div className="bg-green-100 p-8 rounded-xl text-center space-y-4 shadow-sm border border-green-200">
          <h2 className="text-xl text-green-800 font-bold">Winner</h2>
          <p className="text-5xl font-black text-green-600">{poll.winner}</p>
        </div>
      ) : poll.status === 'nominating' ? (
        <div className="space-y-6">
          {!profile?.displayName && (
             <div className="bg-yellow-50 text-yellow-800 p-4 rounded-xl border border-yellow-200 text-sm font-bold text-center shadow-sm">
                You must set a display name exclusively on the Home Page before participating in polls!
             </div>
          )}
          <div className="bg-background p-6 rounded-xl border border-border shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-foreground">Nominate a Book</h2>
            <p className="text-sm text-muted-foreground">Choose a recommendation or type a new title. New titles also go on the community list.</p>
            
            <div className="space-y-3">
              {listFailed && <p role="alert">Recommendations unavailable. You can still type a title.</p>}
              <input aria-label="Book title" maxLength={300}
                value={nominationTitle}
                onChange={e => setNominationTitle(e.target.value)}
                placeholder={profile?.displayName ? "Type a book title..." : "Identity Required"}
                disabled={busy || !profile?.displayName}
                className="w-full border-2 border-border rounded-lg p-3 outline-none focus:ring-2 focus:ring-primary transition-all font-medium disabled:opacity-50"
                list="recommendations-list"
              />
              <datalist id="recommendations-list">
                {recommendations.map(rec => (
                   <option key={rec.id} value={rec.title}>{rec.author ? `by ${rec.author}` : ''}</option>
                ))}
              </datalist>
              <div className="flex gap-3">
                <button onClick={() => handleNominate(nominationTitle)} disabled={busy || !nominationTitle.trim() || !profile?.displayName} className="flex-1 bg-primary text-primary-foreground font-bold py-3 rounded-lg hover:opacity-90 disabled:opacity-50 transition-all">
                  Submit Nomination
                </button>
                <button onClick={() => handleNominate(null)} disabled={busy || !profile?.displayName} className="flex-1 bg-muted text-foreground font-bold py-3 rounded-lg hover:opacity-90 disabled:opacity-50 transition-all">
                  Skip
                </button>
              </div>
            </div>
            {profile?.displayName && poll.nominations[myId] && (
               <div role="status" className="mt-4 p-3 bg-blue-50 text-blue-800 rounded-lg text-sm font-medium border border-blue-100">
                 Saved nomination · {poll.nominations[myId].title || 'Skipped'}
               </div>
            )}
          </div>
          
          <div className="bg-secondary p-6 rounded-xl border border-border">
            <h3 className="font-bold text-foreground mb-4 border-b pb-2">Group Nominations</h3>
            <ul className="space-y-3">
              {Object.entries(poll.nominations || {}).map(([voterName, nom]) => (
                 <li key={voterName} className="flex justify-between items-center text-sm">
                   <span className="font-medium text-foreground">{poll.names?.[voterName] ?? voterName}</span>
                   <span className="bg-background px-3 py-1 rounded border shadow-sm font-semibold">{nom.title || 'Skipped'}</span>
                 </li>
              ))}
            </ul>
            {Object.keys(poll.nominations || {}).length === 0 && <p className="text-sm text-muted-foreground italic">No one has nominated yet.</p>}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {!profile?.displayName ? (
             <div className="bg-yellow-50 text-yellow-800 p-4 rounded-xl border border-yellow-200 text-sm font-bold text-center shadow-sm">
                You must set a display name exclusively on the Home Page before participating in polls!
             </div>
          ) : (
             <h3 className="font-semibold text-lg mt-4 text-foreground">Casting vote as <span className="text-primary">{profile.displayName}</span></h3>
          )}
          <p role="status" className="text-sm font-medium">
            Round {currentRoundIndex + 1} · {currentVotes[myId] ? 'Vote saved for ' + currentVotes[myId] + '. Tap another book to change it.' : 'Choose one book.'}
          </p>
          <div className="space-y-2">
            {poll.options.map((opt: string) => (
              <button 
                key={opt}
                aria-pressed={currentVotes[myId] === opt}
                onClick={() => handleVote(opt)}
                disabled={busy || !profile?.displayName}
                className={`w-full p-4 border-2 rounded-xl text-left font-medium transition-all ${
                  currentVotes[myId] === opt ? 'bg-primary text-primary-foreground border-blue-600 shadow-md transform scale-[1.02]' : 'hover:bg-secondary hover:border-blue-300'
                } disabled:opacity-50 disabled:hover:scale-100`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {poll.status === 'voting' && (
        <div className="mt-12 space-y-6">
          <h3 className="text-xl font-bold text-foreground border-b pb-2">Previous Rounds</h3>
          {poll.rounds.map((round, idx) => {
            if (idx === currentRoundIndex && poll.status === 'voting') return null; 
            return (
              <div key={idx} className="bg-secondary p-4 rounded-xl border-2 border-border shadow-sm">
                <h4 className="font-bold text-foreground mb-3 flex items-center gap-2">
                  <span className="bg-muted text-foreground w-6 h-6 rounded-full flex items-center justify-center text-xs">{idx + 1}</span> 
                  Round {idx + 1}
                </h4>
                {Object.entries(round.votes).length === 0 ? <p className="text-sm text-muted-foreground italic">No votes recorded.</p> : null}
                <ul className="space-y-2 text-sm">
                  {Object.entries(round.votes).map(([voter, choice]) => (
                    <li key={voter} className="flex justify-between border-b border-border pb-2">
                      <span className="text-foreground font-medium">{poll.names?.[voter] ?? voter}</span>
                      <span className="font-bold text-foreground">{String(choice)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          }).reverse()}
          
          {poll.eliminated.length > 0 && (
            <div className="p-4 bg-red-50 border-2 border-red-100 text-red-800 rounded-xl mt-6">
              <h4 className="font-bold mb-3 flex items-center gap-2">
                <span className="text-red-500">✗</span> Eliminated
              </h4>
              <div className="flex gap-2 flex-wrap">
                {poll.eliminated.map((opt: string) => (
                  <span key={opt} className="bg-background border border-red-200 text-red-700 px-3 py-1.5 rounded-lg text-sm font-medium shadow-sm line-through decoration-red-400">
                    {opt}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PollPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return (
    <AuthContainer>
      {(auth) => <PollView code={code} profile={auth.profile} />}
    </AuthContainer>
  );
}
