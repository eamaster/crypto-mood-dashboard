ALTER TABLE chat_messages ADD COLUMN thread TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_messages ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_messages ADD COLUMN asset TEXT;
CREATE INDEX chat_thread_history ON chat_messages(thread,id);
