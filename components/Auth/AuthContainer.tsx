'use client';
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
    const { data: { session } } = await supabase.auth.getSession();
    if (version !== request.current()) return;
    setSession(session);
    setLookupFailed(false);
    setProfile(null);
    if (session?.user) {
      const { data: id, error } = await supabase.rpc('bookclub_profile_id');
      if (version !== request.current()) return;
      if (error || !id) {
        setLookupFailed(true);
      } else {
        const result = await supabase.from('bookclub_profiles').select('*').eq('id', id).maybeSingle();
        if (version !== request.current()) return;
        setLookupFailed(Boolean(result.error) || (!result.data && id !== session.user.id));
        setProfile(result.data);
      }
    }
    setLoading(false);
  }, [supabase, request]);

  useEffect(() => {
    // INITIAL_SESSION also covers page load. Wait for the auth lock to release.
    let timer: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      clearTimeout(timer);
      timer = setTimeout(checkUser, 0);
    });
    return () => {
      clearTimeout(timer);
      request.next();
      subscription.unsubscribe();
    };
  }, [checkUser, supabase, request]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  if (session && lookupFailed) {
    return <p role="alert">Could not load your profile. <button className="underline" onClick={checkUser}>Retry</button></p>;
  }

  return <>{children({ session, profile, loading, checkUser, handleSignOut })}</>;
}
