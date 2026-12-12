ALTER TABLE trades ADD COLUMN fee INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trades ADD COLUMN automated INTEGER NOT NULL DEFAULT 0;
CREATE TABLE practice_profiles (guest TEXT PRIMARY KEY REFERENCES guests(id), full_name TEXT NOT NULL, country TEXT NOT NULL, avatar TEXT NOT NULL);
CREATE TABLE practice_access (guest TEXT PRIMARY KEY REFERENCES guests(id), spent INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE practice_rules (guest TEXT PRIMARY KEY REFERENCES guests(id), revision TEXT NOT NULL, coin TEXT NOT NULL, side TEXT NOT NULL, threshold REAL NOT NULL, cents INTEGER NOT NULL, state TEXT NOT NULL, checked INTEGER NOT NULL, deadline INTEGER NOT NULL);
CREATE INDEX practice_due ON practice_rules(state,checked);
CREATE TABLE practice_checkouts (id TEXT PRIMARY KEY,guest TEXT NOT NULL REFERENCES guests(id),amount INTEGER NOT NULL,duration INTEGER NOT NULL,provider_id TEXT UNIQUE,url TEXT,status TEXT NOT NULL,created INTEGER NOT NULL,checked INTEGER NOT NULL);
CREATE UNIQUE INDEX one_open_checkout ON practice_checkouts(guest) WHERE status IN ('creating','pending');
CREATE INDEX pending_checkouts ON practice_checkouts(status,checked);
CREATE TRIGGER fulfill_practice_checkout AFTER UPDATE OF status ON practice_checkouts WHEN NEW.status='paid' AND OLD.status='pending' BEGIN
 INSERT INTO practice_access VALUES(NEW.guest,0,NEW.checked+NEW.duration) ON CONFLICT(guest) DO UPDATE SET expires=max(expires,NEW.checked)+NEW.duration;
END;
