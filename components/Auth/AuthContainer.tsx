'use client';
import { report } from '@/lib/diagnostics';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';

import type { Session } from '@supabase/supabase-js';
import type { Profile } from '@prisma/client';

export interface AuthContextType {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  checkUser: () => Promise<void>;
  handleSignOut: () => Promise<void>;
}

export default function AuthContainer({ children }: { children: (auth: AuthContextType) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();
  const [lookupFailed, setLookupFailed] = useState(false);

  const request = useMemo(() => {
    let version = 0;
    return { next: () => ++version, current: () => version };
  }, []);
  const checkUser = useCallback(async () => {
    const version = request.next();
    setLoading(true);
    setLookupFailed(false);
    let stage: 'session' | 'mapping' | 'profile' = 'session';
    const timeout = setTimeout(() => {
      if (version !== request.current()) return;
      request.next();
      report(`auth.${stage}.timeout`);
      setLookupFailed(true);
      setLoading(false);
    }, 15000);
    try {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (version !== request.current()) return;
      if (error) throw error;
      setSession(session);
      setProfile(null);
      if (!session?.user) return;

      stage = 'mapping';
      const mapping = await supabase.rpc('bookclub_profile_id');
      if (version !== request.current()) return;
      if (mapping.error || !mapping.data) throw new Error('Login mapping unavailable');

      stage = 'profile';
      const result = await supabase.from('bookclub_profiles').select('*').eq('id', mapping.data).maybeSingle();
      if (version !== request.current()) return;
      if (result.error || (!result.data && mapping.data !== session.user.id)) {
        throw new Error('Profile unavailable');
      }
      setProfile(result.data);
    } catch {
      if (version !== request.current()) return;
      report(`auth.${stage}.failed`);
      setLookupFailed(true);
    } finally {
      clearTimeout(timeout);
      if (version === request.current()) setLoading(false);
    }
  }, [supabase, request]);

  useEffect(() => {
    // INITIAL_SESSION also covers page load. Wait for the auth lock to release.
    const initial = setTimeout(() => {
      if (request.current() !== initialVersion) return;
      report('auth.initial.timeout');
      setLookupFailed(true);
      setLoading(false);
    }, 15000);
    const initialVersion = request.current();
    let timer: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      clearTimeout(initial);
      clearTimeout(timer);
      timer = setTimeout(checkUser, 0);
    });
    return () => {
      clearTimeout(initial);
      clearTimeout(timer);
      request.next();
      subscription.unsubscribe();
    };
  }, [checkUser, supabase, request]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  if (lookupFailed) {
    return <p role="alert">Could not load your profile. <button className="underline" onClick={checkUser}>Retry</button></p>;
  }

  return <>{children({ session, profile, loading, checkUser, handleSignOut })}</>;
}
