-- Custom Minecraft capes for Mono Accounts. Capes are 64x32 PNG files stored
-- as base64 text so both the Cloudflare Worker and the zero-dependency Node
-- backend can serve the exact same JSON contract. `cape_updated_at` is 0 when
-- the account has no custom cape.
ALTER TABLE accounts ADD COLUMN cape_png TEXT;
ALTER TABLE accounts ADD COLUMN cape_updated_at INTEGER NOT NULL DEFAULT 0;
