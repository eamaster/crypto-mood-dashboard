CREATE TABLE room_members (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  guest TEXT NOT NULL UNIQUE REFERENCES guests(id) ON DELETE CASCADE
);
INSERT INTO room_members(guest) SELECT id FROM guests ORDER BY created,id;
CREATE TRIGGER new_room_member AFTER INSERT ON guests BEGIN
  INSERT INTO room_members(guest) VALUES(NEW.id);
END;

ALTER TABLE chat_messages ADD COLUMN reply_to INTEGER REFERENCES chat_messages(id) ON DELETE SET NULL;
CREATE INDEX chat_replies ON chat_messages(reply_to);

CREATE TABLE device_sessions (
  token TEXT PRIMARY KEY,
  guest TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX guest_devices ON device_sessions(guest);
CREATE INDEX device_expiry ON device_sessions(expires);
CREATE TRIGGER reset_guest_devices AFTER UPDATE OF recovery ON guests BEGIN
  DELETE FROM device_sessions WHERE guest=NEW.id;
END;
