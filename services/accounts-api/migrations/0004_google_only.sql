-- Mono Accounts is Google-only. Remove password hashes, login throttling,
-- sessions created before the change and any old password-only accounts.
-- Those accounts can no longer authenticate; deleting them frees their
-- usernames so the owner can link the same username (and offline UUID) to a
-- Google account from Mono Launcher.
DELETE FROM sessions;

DELETE FROM friends
WHERE a IN (SELECT id FROM accounts WHERE google_sub IS NULL OR google_sub = '')
   OR b IN (SELECT id FROM accounts WHERE google_sub IS NULL OR google_sub = '');

DELETE FROM messages
WHERE sender_id IN (SELECT id FROM accounts WHERE google_sub IS NULL OR google_sub = '')
   OR recipient_id IN (SELECT id FROM accounts WHERE google_sub IS NULL OR google_sub = '');

DELETE FROM mod_inbox
WHERE recipient_id IN (SELECT id FROM accounts WHERE google_sub IS NULL OR google_sub = '');

DELETE FROM accounts WHERE google_sub IS NULL OR google_sub = '';

DROP TABLE IF EXISTS login_throttle;
ALTER TABLE accounts DROP COLUMN password_hash;
UPDATE accounts SET auth_provider = 'google';
