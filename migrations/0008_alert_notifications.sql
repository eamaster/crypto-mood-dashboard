ALTER TABLE chat_subscriptions ADD COLUMN chat_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE chat_subscriptions ADD COLUMN alerts_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_subscriptions ADD COLUMN alert_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_subscriptions ADD COLUMN alert_cursor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_subscriptions ADD COLUMN alert_attempt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chat_subscriptions ADD COLUMN push_keys TEXT;
CREATE INDEX alert_push_devices ON chat_subscriptions(guest) WHERE alerts_enabled=1;
CREATE TRIGGER notify_price_alert AFTER UPDATE OF triggered ON alerts
WHEN OLD.triggered IS NULL AND NEW.triggered IS NOT NULL BEGIN
  UPDATE chat_subscriptions SET alert_count=alert_count+1 WHERE guest=NEW.guest AND alerts_enabled=1;
END;
CREATE INDEX member_alerts ON alerts(guest,triggered);
CREATE TRIGGER keep_push_on_save AFTER UPDATE OF username ON guests
WHEN OLD.username IS NULL AND NEW.username IS NOT NULL BEGIN
  UPDATE chat_subscriptions SET session=NEW.session WHERE guest=NEW.id AND session=OLD.session;
END;
