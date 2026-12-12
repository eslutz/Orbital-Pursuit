CREATE TABLE orbital.players (
  id varchar(36) PRIMARY KEY,
  callsign varchar(20) COLLATE Latin1_General_100_CI_AS NOT NULL CHECK (LEN(callsign) >= 2 AND callsign COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^A-Za-z0-9_-]%'),
  recovery_hash varchar(64) NOT NULL,
  preferences nvarchar(max) NOT NULL DEFAULT '{}',
  created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE UNIQUE INDEX players_callsign ON orbital.players(callsign);

CREATE TABLE orbital.passkeys (
  cred_id varchar(1400) COLLATE Latin1_General_100_BIN2 PRIMARY KEY NONCLUSTERED,
  player varchar(36) NOT NULL REFERENCES orbital.players(id) ON DELETE CASCADE,
  public_key nvarchar(max) NOT NULL,
  counter bigint NOT NULL CHECK (counter >= 0),
  registered_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX passkeys_player ON orbital.passkeys(player);

CREATE TABLE orbital.sessions (
  hash varchar(64) PRIMARY KEY,
  player varchar(36) NOT NULL REFERENCES orbital.players(id) ON DELETE CASCADE,
  expires datetime2 NOT NULL
);
CREATE INDEX sessions_expires ON orbital.sessions(expires);
CREATE INDEX sessions_player ON orbital.sessions(player);

-- Registration references a proposed player ID before the account exists.
CREATE TABLE orbital.challenges (
  hash varchar(64) PRIMARY KEY,
  challenge nvarchar(max) NOT NULL,
  action nvarchar(max) NOT NULL,
  player varchar(36),
  callsign nvarchar(max),
  recovery_hash varchar(64),
  expires datetime2 NOT NULL DEFAULT DATEADD(minute,5,SYSUTCDATETIME())
);
CREATE INDEX challenges_expires ON orbital.challenges(expires);

CREATE TABLE orbital.competitions (
  id varchar(36) PRIMARY KEY,
  owner varchar(36) NOT NULL REFERENCES orbital.players(id) ON DELETE CASCADE,
  name nvarchar(max) NOT NULL,
  code varchar(10)
);
CREATE UNIQUE INDEX invite ON orbital.competitions(code) WHERE code IS NOT NULL;
CREATE TABLE orbital.competition_members (
  competition varchar(36) NOT NULL REFERENCES orbital.competitions(id) ON DELETE CASCADE,
  player varchar(36) NOT NULL REFERENCES orbital.players(id),
  PRIMARY KEY (competition, player)
);
CREATE INDEX membership_player ON orbital.competition_members(player);

CREATE TABLE orbital.campaign_runs (
  id varchar(36) PRIMARY KEY,
  player varchar(36) NOT NULL REFERENCES orbital.players(id) ON DELETE CASCADE,
  rules nvarchar(max) NOT NULL,
  started_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
  expires datetime2 NOT NULL DEFAULT DATEADD(hour,72,SYSUTCDATETIME()),
  finished_at datetime2,
  score integer,
  bonus integer,
  results nvarchar(max)
);
CREATE INDEX campaign_runs_history ON orbital.campaign_runs(player, finished_at DESC);
CREATE INDEX campaign_runs_expires ON orbital.campaign_runs(expires) WHERE finished_at IS NULL;

-- Membership at launch, cleared when the player leaves the room.
CREATE TABLE orbital.run_competitions (
  run varchar(36) NOT NULL REFERENCES orbital.campaign_runs(id),
  competition varchar(36) NOT NULL,
  player varchar(36) NOT NULL,
  PRIMARY KEY (run, competition),
  FOREIGN KEY (competition, player) REFERENCES orbital.competition_members(competition,player) ON DELETE CASCADE
);

CREATE TABLE orbital.leaderboard_entries (
  player varchar(36) PRIMARY KEY REFERENCES orbital.players(id) ON DELETE CASCADE,
  run varchar(36) NOT NULL REFERENCES orbital.campaign_runs(id),
  score integer NOT NULL
);
CREATE INDEX leaderboard_score ON orbital.leaderboard_entries(score DESC);
CREATE TABLE orbital.competition_scores (
  competition varchar(36) NOT NULL,
  player varchar(36) NOT NULL,
  run varchar(36) NOT NULL REFERENCES orbital.campaign_runs(id),
  score integer NOT NULL,
  PRIMARY KEY (competition, player),
  FOREIGN KEY (competition, player) REFERENCES orbital.competition_members(competition,player) ON DELETE CASCADE
);
CREATE INDEX competition_score ON orbital.competition_scores(competition, score DESC);
