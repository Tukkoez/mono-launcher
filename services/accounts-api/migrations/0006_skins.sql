-- Custom Minecraft skins for Mono Accounts. Skins are 64x64 PNG files stored
-- as base64 text so both the Cloudflare Worker and the zero-dependency Node
-- backend can serve the exact same JSON contract. `skin_updated_at` is 0 when
-- the account uses the default Minecraft skin.
ALTER TABLE accounts ADD COLUMN skin_png TEXT;
ALTER TABLE accounts ADD COLUMN skin_model TEXT NOT NULL DEFAULT 'classic';
ALTER TABLE accounts ADD COLUMN skin_updated_at INTEGER NOT NULL DEFAULT 0;
