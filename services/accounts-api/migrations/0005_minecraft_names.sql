-- Separate the permanent Mono username from the editable Minecraft player
-- name. Existing accounts start with the same Minecraft name as their Mono
-- username so their offline player UUID stays unchanged until they change it.
ALTER TABLE accounts ADD COLUMN minecraft_name TEXT;
ALTER TABLE accounts ADD COLUMN minecraft_name_lower TEXT;

UPDATE accounts
SET minecraft_name = username,
    minecraft_name_lower = username_lower
WHERE minecraft_name IS NULL OR minecraft_name = '';

CREATE UNIQUE INDEX IF NOT EXISTS accounts_minecraft_name_lower_idx
  ON accounts(minecraft_name_lower);

-- Names must be unique across both fields, not just within each column:
-- a Minecraft name cannot equal another user's Mono username or Minecraft
-- name, and a new Mono username cannot equal another user's Minecraft name.
CREATE TRIGGER IF NOT EXISTS accounts_names_unique_on_insert
BEFORE INSERT ON accounts
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM accounts
  WHERE minecraft_name_lower = NEW.username_lower
     OR username_lower = NEW.minecraft_name_lower
     OR minecraft_name_lower = NEW.minecraft_name_lower
)
BEGIN
  SELECT RAISE(ABORT, 'UNIQUE constraint failed: accounts.name_collision');
END;

CREATE TRIGGER IF NOT EXISTS accounts_minecraft_name_unique_on_update
BEFORE UPDATE OF minecraft_name_lower ON accounts
FOR EACH ROW
WHEN EXISTS (
  SELECT 1 FROM accounts
  WHERE id <> NEW.id
    AND (username_lower = NEW.minecraft_name_lower
      OR minecraft_name_lower = NEW.minecraft_name_lower)
)
BEGIN
  SELECT RAISE(ABORT, 'UNIQUE constraint failed: accounts.name_collision');
END;
