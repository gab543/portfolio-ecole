CREATE TABLE IF NOT EXISTS portfolio_profile (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hero_title text NOT NULL DEFAULT '',
  hero_intro text NOT NULL DEFAULT '',
  availability text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO portfolio_profile (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
