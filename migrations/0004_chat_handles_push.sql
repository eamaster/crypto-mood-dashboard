CREATE TABLE chat_handles (
  member INTEGER PRIMARY KEY REFERENCES room_members(number) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE DEFAULT ('guest_' || lower(hex(randomblob(6))))
);
INSERT INTO chat_handles(member) SELECT number FROM room_members;
CREATE TRIGGER allocate_chat_handle AFTER INSERT ON room_members BEGIN
  INSERT INTO chat_handles(member) VALUES(NEW.number);
END;
CREATE TABLE chat_subscriptions (
  endpoint TEXT PRIMARY KEY,
  guest TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  session TEXT NOT NULL,
  cursor INTEGER NOT NULL,
  next_attempt INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX push_session ON chat_subscriptions(session);
