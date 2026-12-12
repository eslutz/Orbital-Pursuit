CREATE TABLE players (
  id uuid PRIMARY KEY,
  callsign text NOT NULL CHECK (callsign ~ '^[A-Za-z0-9_-]{2,20}$'),
  recovery_hash text NOT NULL,
  preferences jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX players_callsign ON players(lower(callsign));

CREATE TABLE passkeys (
  cred_id text PRIMARY KEY,
  player uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  public_key text NOT NULL,
  counter bigint NOT NULL CHECK (counter >= 0),
  registered_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX passkeys_player ON passkeys(player);

CREATE TABLE sessions (
  hash text PRIMARY KEY,
  player uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE INDEX sessions_expires ON sessions(expires);
CREATE INDEX sessions_player ON sessions(player);

-- Registration references a proposed player ID before the account exists.
CREATE TABLE challenges (
  hash text PRIMARY KEY,
  challenge text NOT NULL,
  action text NOT NULL,
  player uuid,
  callsign text,
  recovery_hash text,
  expires timestamptz NOT NULL DEFAULT now() + interval '5 minutes'
);
CREATE INDEX challenges_expires ON challenges(expires);

CREATE TABLE competitions (
  id uuid PRIMARY KEY,
  owner uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  name text NOT NULL,
  code text UNIQUE
);
CREATE TABLE competition_members (
  competition uuid NOT NULL REFERENCES competitions ON DELETE CASCADE,
  player uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  PRIMARY KEY (competition, player)
);
CREATE INDEX membership_player ON competition_members(player);

CREATE TABLE campaign_runs (
  id uuid PRIMARY KEY,
  player uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  rules text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires timestamptz NOT NULL DEFAULT now() + interval '72 hours',
  finished_at timestamptz,
  score integer,
  bonus integer,
  results jsonb
);
CREATE INDEX campaign_runs_history ON campaign_runs(player, finished_at DESC);
CREATE INDEX campaign_runs_expires ON campaign_runs(expires) WHERE finished_at IS NULL;

-- Membership at launch, cleared when the player leaves the room.
CREATE TABLE run_competitions (
  run uuid NOT NULL REFERENCES campaign_runs ON DELETE CASCADE,
  competition uuid NOT NULL,
  player uuid NOT NULL,
  PRIMARY KEY (run, competition),
  FOREIGN KEY (competition, player) REFERENCES competition_members ON DELETE CASCADE
);

CREATE TABLE leaderboard_entries (
  player uuid PRIMARY KEY REFERENCES players ON DELETE CASCADE,
  run uuid NOT NULL REFERENCES campaign_runs ON DELETE CASCADE,
  score integer NOT NULL
);
CREATE INDEX leaderboard_score ON leaderboard_entries(score DESC);
CREATE TABLE competition_scores (
  competition uuid NOT NULL,
  player uuid NOT NULL,
  run uuid NOT NULL REFERENCES campaign_runs ON DELETE CASCADE,
  score integer NOT NULL,
  PRIMARY KEY (competition, player),
  FOREIGN KEY (competition, player) REFERENCES competition_members ON DELETE CASCADE
);
CREATE INDEX competition_score ON competition_scores(competition, score DESC);
