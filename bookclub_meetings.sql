-- Apply once after the book and login alias migrations.
BEGIN;
CREATE TABLE public.bookclub_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "meetingDate" date UNIQUE,
  "hostId" text REFERENCES public.bookclub_profiles(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  location text,
  "pollId" text UNIQUE REFERENCES public.bookclub_scheduling_polls(id) ON DELETE SET NULL ON UPDATE CASCADE,
  version integer NOT NULL DEFAULT 1
);
CREATE INDEX "bookclub_meetings_hostId_idx" ON public.bookclub_meetings ("hostId");
CREATE TABLE public.bookclub_meeting_books (
  "bookId" text PRIMARY KEY REFERENCES public.bookclub_books(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "meetingId" uuid NOT NULL REFERENCES public.bookclub_meetings(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "bookclub_meeting_books_meetingId_idx" ON public.bookclub_meeting_books ("meetingId");
ALTER TABLE public.bookclub_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookclub_meeting_books ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bookclub_meetings, public.bookclub_meeting_books FROM PUBLIC, anon, authenticated;

-- Only confirmed schedules are evidence of dates. Never infer book links from completedAt.
INSERT INTO public.bookclub_meetings ("meetingDate", "pollId", location)
SELECT ("finalDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Los_Angeles')::date, id, location
FROM public.bookclub_scheduling_polls
WHERE status = 'FINALIZED' AND "finalDate" IS NOT NULL
ORDER BY "createdAt" DESC ON CONFLICT ("meetingDate") DO NOTHING;

CREATE FUNCTION public.bookclub_sync_meeting() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  today date := (CURRENT_TIMESTAMP AT TIME ZONE 'America/Los_Angeles')::date;
  day date;
BEGIN
  IF TG_OP <> 'DELETE' AND NEW.status = 'FINALIZED' AND NEW."finalDate" IS NOT NULL THEN
    day := (NEW."finalDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Los_Angeles')::date;
    INSERT INTO public.bookclub_meetings ("meetingDate", "pollId", location)
    VALUES (day, NEW.id, NEW.location)
    ON CONFLICT ("pollId") DO UPDATE SET "meetingDate" = EXCLUDED."meetingDate",
      location = EXCLUDED.location, version = bookclub_meetings.version + 1;
  ELSIF TG_OP <> 'INSERT' AND OLD.status = 'FINALIZED' THEN
    -- Keep past meetings even if their scheduling round is later removed.
    DELETE FROM public.bookclub_meetings WHERE "pollId" = OLD.id AND "meetingDate" >= today;
    UPDATE public.bookclub_meetings SET "pollId" = NULL, version = version + 1 WHERE "pollId" = OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.bookclub_sync_meeting() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER bookclub_sync_meeting
  AFTER INSERT OR UPDATE OF "finalDate", status, location ON public.bookclub_scheduling_polls
  FOR EACH ROW EXECUTE FUNCTION public.bookclub_sync_meeting();
CREATE TRIGGER bookclub_unschedule_meeting
  BEFORE DELETE ON public.bookclub_scheduling_polls
  FOR EACH ROW EXECUTE FUNCTION public.bookclub_sync_meeting();

CREATE FUNCTION public.bookclub_transfer_host_history() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.bookclub_meetings SET "hostId" = NEW.profile_id, version = version + 1
    WHERE "hostId" = NEW.login_id::text;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.bookclub_transfer_host_history() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER bookclub_transfer_host_history AFTER INSERT ON public.bookclub_login_aliases
  FOR EACH ROW EXECUTE FUNCTION public.bookclub_transfer_host_history();
COMMIT;
