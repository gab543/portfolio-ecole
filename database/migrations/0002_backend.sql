CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS admins_email_lower_uq ON admins (lower(email));

CREATE TABLE IF NOT EXISTS media_items (
  id uuid PRIMARY KEY,
  pathname text NOT NULL UNIQUE,
  url text NOT NULL UNIQUE,
  download_url text NOT NULL,
  filename text NOT NULL,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  alt_text text NOT NULL DEFAULT '',
  media_kind text NOT NULL CHECK (media_kind IN ('image', 'cv')),
  uploaded_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE portfolio_profile
  ADD COLUMN IF NOT EXISTS full_name text NOT NULL DEFAULT 'Gabriel Caboche',
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS about text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hero_primary_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hero_primary_href text NOT NULL DEFAULT '#projets',
  ADD COLUMN IF NOT EXISTS hero_secondary_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS hero_secondary_href text NOT NULL DEFAULT '#contact',
  ADD COLUMN IF NOT EXISTS portrait_media_id uuid REFERENCES media_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cv_media_id uuid REFERENCES media_items(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS social_links (
  id uuid PRIMARY KEY,
  label text NOT NULL,
  url text NOT NULL,
  icon text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  context text NOT NULL DEFAULT '',
  challenge text NOT NULL DEFAULT '',
  solution text NOT NULL DEFAULT '',
  results text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT '',
  technologies text[] NOT NULL DEFAULT '{}',
  repository_url text,
  demo_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  is_featured boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  started_at date,
  completed_at date,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS projects_public_order_idx ON projects (status, sort_order, published_at DESC);

CREATE TABLE IF NOT EXISTS project_categories (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  PRIMARY KEY (project_id, category_id)
);

CREATE TABLE IF NOT EXISTS skills (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  group_name text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_skills (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
  PRIMARY KEY (project_id, skill_id)
);

CREATE TABLE IF NOT EXISTS project_media (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_items(id) ON DELETE RESTRICT,
  alt_text text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_cover boolean NOT NULL DEFAULT false,
  PRIMARY KEY (project_id, media_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS project_media_single_cover_uq ON project_media (project_id) WHERE is_cover;

CREATE TABLE IF NOT EXISTS experiences (
  id uuid PRIMARY KEY,
  organization text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  started_at date,
  completed_at date,
  is_education boolean NOT NULL DEFAULT false,
  is_visible boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL DEFAULT '',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'archived')),
  received_at timestamptz NOT NULL DEFAULT now(),
  ip_fingerprint text
);
CREATE INDEX IF NOT EXISTS contact_messages_inbox_idx ON contact_messages (status, received_at DESC);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id uuid PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions (expires_at);

CREATE TABLE IF NOT EXISTS api_rate_limits (
  scope text NOT NULL,
  key_hash text NOT NULL,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  request_count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (scope, key_hash)
);
