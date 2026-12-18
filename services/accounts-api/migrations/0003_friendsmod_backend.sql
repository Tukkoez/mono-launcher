-- FriendsMod-compatible backend on D1.
-- `accounts.world` now stores the direct-play host address (IP:port) instead
-- of an old relay world code. The relay table is retired.
DROP TABLE IF EXISTS world_rooms;
UPDATE accounts SET world = NULL;

-- Non-destructive launcher chat history lives in `messages`; FriendsMod's
-- destructive GET /messages drains this separate per-account inbox instead.
CREATE TABLE IF NOT EXISTS mod_inbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  text TEXT NOT NULL,
  ts INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS mod_inbox_recipient_idx ON mod_inbox(recipient_id, id);
