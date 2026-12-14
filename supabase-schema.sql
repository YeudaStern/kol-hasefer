-- ============================================================================
-- Kol HaSefer AI - Production High-Scale PostgreSQL / Supabase Schema
-- Designed for tens of thousands of comments, heavy AI generation traffic,
-- private/public Torah library, voice comments, delayed pickup, and admin inbox.
-- ============================================================================

-- 1. Community & Personal Torah Library (Private + Public)
CREATE TABLE IF NOT EXISTS public.library_items (
  id TEXT PRIMARY KEY,
  short_code INTEGER GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'סיכומי שיעורים',
  topic TEXT DEFAULT '',
  author_name TEXT NOT NULL DEFAULT 'לומד תורה',
  owner_id TEXT NOT NULL,
  owner_phone TEXT DEFAULT '',
  owner_email TEXT DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  summary TEXT DEFAULT '',
  content TEXT NOT NULL,
  file_type TEXT NOT NULL DEFAULT 'doc',
  downloads INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  reports_count INTEGER NOT NULL DEFAULT 0,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_items_public_recent
  ON public.library_items (visibility, is_hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_owner
  ON public.library_items (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_category
  ON public.library_items (category, visibility, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_short_code
  ON public.library_items (short_code);

-- 2. Normalized Comments Table (Scales cleanly to 100,000+ comments with pagination)
CREATE TABLE IF NOT EXISTS public.library_comments (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES public.library_items(id) ON DELETE CASCADE,
  item_owner_id TEXT NOT NULL,
  item_owner_phone TEXT DEFAULT '',
  sender_name TEXT NOT NULL DEFAULT 'לומד תורה',
  sender_phone TEXT DEFAULT '',
  body_text TEXT NOT NULL CHECK (char_length(body_text) <= 500),
  source_type TEXT NOT NULL DEFAULT 'text' CHECK (source_type IN ('text', 'voice_web', 'voice_phone')),
  duration_sec INTEGER DEFAULT 0 CHECK (duration_sec <= 60),
  is_read_by_owner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_comments_item_recent
  ON public.library_comments (item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_comments_owner_unread
  ON public.library_comments (item_owner_phone, is_read_by_owner, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_comments_owner_id
  ON public.library_comments (item_owner_id, is_read_by_owner, created_at DESC);

-- 3. Contact Inquiries & Admin Replies (Synced to User Personal Inbox + Email)
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT DEFAULT '',
  user_name TEXT NOT NULL,
  user_email TEXT DEFAULT '',
  user_phone TEXT DEFAULT '',
  subject TEXT NOT NULL DEFAULT 'פנייה כללית',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'closed')),
  admin_reply TEXT DEFAULT '',
  replied_at TIMESTAMPTZ,
  reply_read_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_created
  ON public.contact_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_user_email
  ON public.contact_messages (user_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_user_id
  ON public.contact_messages (user_id, created_at DESC);

-- 4. Delayed Pickup Tracking Jobs (KH-XXXX)
CREATE TABLE IF NOT EXISTS public.pickup_jobs (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pickup_jobs_created
  ON public.pickup_jobs (created_at DESC);

-- 5. Usage Logs & Real-Time Telemetry (Admin Dashboard)
CREATE TABLE IF NOT EXISTS public.usage_logs (
  id BIGSERIAL PRIMARY KEY,
  client_id TEXT NOT NULL,
  ip_hash TEXT DEFAULT '',
  task_type TEXT NOT NULL,
  model_used TEXT DEFAULT '',
  input_bytes INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_created
  ON public.usage_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_logs_task
  ON public.usage_logs (task_type, created_at DESC);

-- 6. Kosher Phone Recordings Log
CREATE TABLE IF NOT EXISTS public.kosher_recordings (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  transcript TEXT NOT NULL,
  audio_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Sponsored Minutes / Pages Donation Pools (תרומת דקות לעילוי נשמת / זיווג)
CREATE TABLE IF NOT EXISTS public.sponsored_pools (
  id TEXT PRIMARY KEY,
  donor_name TEXT NOT NULL DEFAULT 'נדבן',
  dedication_type TEXT NOT NULL DEFAULT 'לעילוי נשמת',
  dedication_text TEXT DEFAULT '',
  resource_type TEXT NOT NULL DEFAULT 'minutes' CHECK (resource_type IN ('minutes', 'pages')),
  topic TEXT NOT NULL DEFAULT 'תמלול שיעורי תורה',
  target_tab TEXT NOT NULL DEFAULT 'audio',
  total_amount INTEGER NOT NULL,
  remaining_amount INTEGER NOT NULL,
  max_per_user INTEGER NOT NULL DEFAULT 20,
  cost_ils INTEGER NOT NULL DEFAULT 0,
  claimed_by JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. AI Improvement Feedback Log (משוב לשיפור המודל)
CREATE TABLE IF NOT EXISTS public.ai_feedback (
  id TEXT PRIMARY KEY,
  user_name TEXT DEFAULT 'משתמש',
  task_type TEXT DEFAULT 'editor',
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

