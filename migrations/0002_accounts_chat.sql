ALTER TABLE guests ADD COLUMN username TEXT;
ALTER TABLE guests ADD COLUMN password_hash TEXT;
CREATE UNIQUE INDEX guest_username ON guests(username) WHERE username IS NOT NULL;
CREATE TABLE chat_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 guest TEXT NOT NULL REFERENCES guests(id),
 nonce TEXT NOT NULL,
 message TEXT NOT NULL,
 created INTEGER NOT NULL,
 UNIQUE(guest, nonce)
);
CREATE INDEX chat_author_time ON chat_messages(guest, created);
CREATE INDEX chat_retention ON chat_messages(created);
