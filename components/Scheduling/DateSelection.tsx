'use client';
import { ConfirmedHost, OtherUpcomingHosts } from '@/components/Hosting';
import { report } from '@/lib/diagnostics';
import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import { apiPath } from '@/lib/routes';
import { Calendar, Check, X, Minus, Loader2, MapPin, Bell } from 'lucide-react';
import { format } from 'date-fns';
import AdminCalendar from './AdminCalendar';
import UserAvailability from './UserAvailability';
import AvailabilityGrid from './AvailabilityGrid';
import RSVPWidget from './RSVPWidget';

export default function DateSelection({ profile }: { profile: any }) {
  const [poll, setPoll] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationInput, setLocationInput] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);
  const [allProfiles, setAllProfiles] = useState<any[]>([]);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [reminderResult, setReminderResult] = useState<{ sent: string[]; errors?: string[] } | null>(null);
  const supabase = createClient();

  const fetchPoll = useCallback(async () => {
    const { data: activePoll, error } = await supabase
      .from('bookclub_scheduling_polls')
      .select(`
        *,
        dates:bookclub_proposed_dates(
          *,
          responses:bookclub_availabilities(
            *,
            user:bookclub_profiles(displayName)
          )
        )
      `)
      .order('createdAt', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') {
        report('schedule.failed');
    }

    setPoll(activePoll);
    if (activePoll) setLocationInput(activePoll.location || '');
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    if (poll?.status === 'VOTING' && profile?.isAdmin) {
      fetch(apiPath('/api/profiles'))
        .then(r => r.json())
        .then(data => setAllProfiles(Array.isArray(data) ? data : []))
        .catch(() => {});
    }
  }, [poll?.status, profile?.isAdmin]);

  useEffect(() => {
    fetchPoll();

    const channel = supabase
      .channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookclub_availabilities' }, () => fetchPoll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookclub_scheduling_polls' }, () => fetchPoll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookclub_proposed_dates' }, () => fetchPoll())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [supabase, fetchPoll]);

  const handleStartProposing = async () => {
    setLoading(true);
    const res = await fetch(apiPath('/api/admin/scheduling/start'), { method: 'POST' });
    const data = await res.json();

    if (!res.ok) {
        alert('Failed to start proposing: ' + (data.error ?? res.statusText));
        setLoading(false);
    } else {
        // Explicitly include empty dates array to prevent crashes
        setPoll({ ...data, dates: [] });
        setLocationInput('');
        setLoading(false);
    }
  };

  const handleSaveLocation = async () => {
    setSavingLocation(true);
    const res = await fetch(apiPath('/api/admin/scheduling/location'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pollId: poll.id, location: locationInput })
    });
    if (res.ok) {
        setEditingLocation(false);
        fetchPoll();
    } else {
        const err = await res.json();
        alert("Failed to save location: " + err.error);
    }
    setSavingLocation(false);
  };

  const handleResetPoll = async () => {
    if (!poll) return;
    if (!confirm('Reset this scheduling round? All proposed dates and availability responses will be deleted.')) return;
    setLoading(true);
    const res = await fetch(apiPath('/api/admin/scheduling/reset'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pollId: poll.id }),
    });
    if (!res.ok) {
      const err = await res.json();
      alert('Failed to reset: ' + err.error);
      setLoading(false);
    } else {
      await fetchPoll();
    }
  };

  const handleSendReminders = async () => {
    setSendingReminders(true);
    setReminderResult(null);
    const res = await fetch(apiPath('/api/admin/scheduling/remind'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pollId: poll.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert('Failed to send reminders: ' + (data.error ?? res.statusText));
    } else {
      setReminderResult(data);
    }
    setSendingReminders(false);
  };

  if (loading && !poll) return <div className="flex justify-center p-8"><Loader2 className="animate-spin text-blue-600" /></div>;

  if (!poll || poll.status === 'IDLE') {
    return (
      <div className="w-full max-w-lg p-8 border-2 border-border bg-background rounded-3xl shadow-lg text-center space-y-4 mx-auto">
        <h2 className="text-2xl font-bold text-foreground flex items-center justify-center gap-2">
            <Calendar className="text-blue-600" /> Date Selection
        </h2>
        <OtherUpcomingHosts />
        <p className="text-muted-foreground italic">The host is choosing dates for the next book club.</p>
        {profile?.isAdmin && (
          <button 
            onClick={handleStartProposing}
            className="bg-primary hover:opacity-90 text-primary-foreground px-8 py-3 rounded-2xl font-bold text-sm shadow-lg transition-all flex items-center gap-2 mx-auto"
            disabled={loading}
          >
            {loading && <Loader2 className="animate-spin w-4 h-4" />}
            Start Proposing Dates
          </button>
        )}
      </div>
    );
  }

  if (poll.status === 'FINALIZED') {
    return (
        <div className="w-full max-w-lg p-8 border-2 border-green-100 bg-green-50/20 rounded-3xl shadow-lg text-center space-y-4 mx-auto">
          <h2 className="text-2xl font-bold text-foreground flex items-center justify-center gap-2">
              🎉 Date Confirmed!
          </h2>
          <div className="bg-background p-6 rounded-2xl shadow-sm border border-green-50">
            <p className="text-muted-foreground font-medium uppercase text-xs tracking-widest mb-1">The next book club is</p>
            <p className="text-2xl font-extrabold text-green-700 mb-4">{format(new Date(poll.finalDate), 'EEEE, MMMM do')}</p>
            
            <div className="pt-4 border-t border-green-100 flex flex-col items-center gap-2">
                <ConfirmedHost finalDate={poll.finalDate} />
                <div className="flex items-center gap-2 text-foreground font-bold">
                    <MapPin className="text-red-500 w-5 h-5" />
                    <span>Location: {poll.location || <span className="text-muted-foreground italic font-normal">TBD (Host to decide)</span>}</span>
                </div>
                
                {profile?.isAdmin && !editingLocation && (
                    <button onClick={() => setEditingLocation(true)} className="text-[10px] text-blue-600 hover:underline uppercase tracking-wider font-bold mt-1">
                        Edit Location
                    </button>
                )}
                
                {profile?.isAdmin && editingLocation && (
                    <div className="flex items-center gap-2 mt-2 w-full max-w-xs">
                        <input 
                            type="text" 
                            className="flex-1 border border-border p-2 rounded-lg text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary"
                            placeholder="Enter location..."
                            value={locationInput}
                            onChange={(e) => setLocationInput(e.target.value)}
                            autoFocus
                        />
                        <button 
                            onClick={handleSaveLocation}
                            disabled={savingLocation}
                            className="bg-primary text-primary-foreground px-3 py-2 rounded-lg text-xs font-bold hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                        >
                            {savingLocation ? <Loader2 className="animate-spin w-3 h-3" /> : 'Save'}
                        </button>
                        <button 
                            onClick={() => {
                                setEditingLocation(false);
                                setLocationInput(poll.location || '');
                            }}
                            className="text-muted-foreground hover:text-foreground p-2"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                )}
            </div>
          </div>
          <OtherUpcomingHosts shownDate={poll.finalDate} />
          <RSVPWidget 
            finalDateId={poll.dates?.find((d: any) => format(new Date(d.date), 'yyyy-MM-dd') === format(new Date(poll.finalDate), 'yyyy-MM-dd'))?.id}
            responses={poll.dates?.find((d: any) => format(new Date(d.date), 'yyyy-MM-dd') === format(new Date(poll.finalDate), 'yyyy-MM-dd'))?.responses || []}
            profile={profile}
            onUpdate={fetchPoll}
          />

          {profile?.isAdmin && (
            <div className="pt-6 border-t border-green-100/50 mt-4">
                <button 
                    onClick={handleStartProposing}
                    className="text-[10px] font-bold uppercase tracking-wider bg-primary text-primary-foreground px-4 py-2 rounded-xl hover:opacity-90 flex items-center gap-2 mx-auto"
                    disabled={loading}
                >
                    {loading && <Loader2 className="animate-spin w-3 h-3" />}
                    Start New Scheduling Round
                </button>
            </div>
          )}
        </div>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto space-y-8">
      <OtherUpcomingHosts />
      <div className="p-8 border-2 border-border bg-background rounded-3xl shadow-xl space-y-6">
        <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Calendar className="text-blue-600" />
            {poll.status === 'PROPOSING' ? 'Choose Potential Dates' : 'Mark Your Availability'}
        </h2>
        
        {poll.status === 'PROPOSING' && profile?.isAdmin ? (
            <AdminCalendar pollId={poll.id} onComplete={fetchPoll} />
        ) : (
            <UserAvailability poll={poll} profile={profile} onUpdate={fetchPoll} />
        )}

        <AvailabilityGrid dates={poll.dates || []} />

        {profile?.isAdmin && (
          <div className="pt-4 border-t border-border flex justify-end">
            <button
              onClick={handleResetPoll}
              disabled={loading}
              className="text-xs border border-red-200 text-red-500 hover:bg-red-50 px-3 py-1.5 rounded-lg font-semibold transition-colors disabled:opacity-50"
            >
              Reset Round
            </button>
          </div>
        )}

        {profile?.isAdmin && poll.status === 'VOTING' && (() => {
          const respondedIds = new Set((poll.dates || []).flatMap((d: any) => d.responses.map((r: any) => r.userId)));
          const pending = allProfiles.filter(p => !respondedIds.has(p.id));

          return (
            <div className="pt-6 border-t border-border mt-4 space-y-3">
              <h3 className="text-sm font-bold text-muted-foreground uppercase tracking-widest">Awaiting Response</h3>

              {pending.length === 0 ? (
                <p className="text-sm text-green-600 font-medium">Everyone has responded!</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {pending.map(p => (
                      <span key={p.id} className="text-sm bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 rounded-full font-medium">
                        {p.displayName || p.email}
                      </span>
                    ))}
                  </div>

                  {reminderResult ? (
                    <div className="text-sm text-green-700 font-medium pt-1">
                      ✓ Sent to: {reminderResult.sent.join(', ') || 'nobody (all responded)'}
                      {reminderResult.errors && reminderResult.errors.length > 0 && (
                        <span className="text-red-600 ml-2">Errors: {reminderResult.errors.join(', ')}</span>
                      )}
                    </div>
                  ) : (
                    <button
                      onClick={handleSendReminders}
                      disabled={sendingReminders}
                      className="flex items-center gap-2 text-sm font-bold bg-amber-500 hover:opacity-90 text-white px-4 py-2 rounded-xl disabled:opacity-50 transition-all"
                    >
                      {sendingReminders ? <Loader2 className="animate-spin w-4 h-4" /> : <Bell className="w-4 h-4" />}
                      Send Reminder{pending.length > 1 ? `s (${pending.length})` : ''}
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
