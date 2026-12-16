-- Messaging (text + voice notes), first-party world relay rooms and Google sign-in.
ALTER TABLE accounts ADD COLUMN google_sub TEXT;
ALTER TABLE accounts ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password';
ALTER TABLE accounts ADD COLUMN email TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS accounts_google_sub_idx ON accounts(google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  read_at INTEGER
);

CREATE INDEX IF NOT EXISTS messages_pair_idx ON messages(sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS messages_recipient_idx ON messages(recipient_id, read_at);
CREATE INDEX IF NOT EXISTS messages_created_idx ON messages(created_at);

CREATE TABLE IF NOT EXISTS world_rooms (
  code TEXT PRIMARY KEY,
  host_id TEXT NOT NULL,
  host_ticket TEXT NOT NULL,
  guest_ticket TEXT,
  guest_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS world_rooms_host_idx ON world_rooms(host_id, closed);
