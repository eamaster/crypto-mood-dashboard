CREATE TABLE trade_budgets (
 guest TEXT NOT NULL, id TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0),
 PRIMARY KEY(guest,id), FOREIGN KEY(guest,id) REFERENCES trades(guest,id)
);
CREATE TABLE chat_spaces (
 id TEXT PRIMARY KEY, title TEXT NOT NULL COLLATE NOCASE UNIQUE,
 kind TEXT NOT NULL CHECK(kind IN ('group','channel')), owner INTEGER NOT NULL REFERENCES room_members(number)
);
CREATE INDEX owned_spaces ON chat_spaces(owner);
CREATE TABLE space_memberships (
 member INTEGER NOT NULL REFERENCES room_members(number), space TEXT NOT NULL,
 PRIMARY KEY(member,space)
);
