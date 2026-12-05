CREATE TABLE guests (
 id TEXT PRIMARY KEY, session TEXT NOT NULL UNIQUE, recovery TEXT NOT NULL UNIQUE,
 created INTEGER NOT NULL, last_day TEXT, streak INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE portfolios (guest TEXT PRIMARY KEY REFERENCES guests(id), cash INTEGER NOT NULL CHECK(cash>=0));
CREATE TABLE positions (guest TEXT NOT NULL REFERENCES guests(id), coin TEXT NOT NULL,
 units INTEGER NOT NULL CHECK(units BETWEEN 0 AND 9007199254740991), basis INTEGER NOT NULL CHECK(basis>=0), PRIMARY KEY(guest,coin));
CREATE TABLE trades (guest TEXT NOT NULL REFERENCES guests(id), id TEXT NOT NULL, coin TEXT NOT NULL,
 side TEXT NOT NULL CHECK(side IN ('buy','sell')), units INTEGER NOT NULL CHECK(units>0),
 price REAL NOT NULL CHECK(price>0), amount INTEGER NOT NULL CHECK(amount>0), basis INTEGER NOT NULL,
 created INTEGER NOT NULL, PRIMARY KEY(guest,id));
CREATE INDEX trade_history ON trades(guest,created);
CREATE TRIGGER book_trade AFTER INSERT ON trades BEGIN
 UPDATE portfolios SET cash=cash+iif(NEW.side='buy',-NEW.amount,NEW.amount) WHERE guest=NEW.guest;
 INSERT OR IGNORE INTO positions VALUES(NEW.guest,NEW.coin,0,0);
 UPDATE positions SET units=units+iif(NEW.side='buy',NEW.units,-NEW.units),
 basis=basis+iif(NEW.side='buy',NEW.amount,-NEW.basis) WHERE guest=NEW.guest AND coin=NEW.coin;
END;
CREATE TABLE rewards (guest TEXT NOT NULL REFERENCES guests(id), event TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY(guest,event));
CREATE TABLE predictions (id INTEGER PRIMARY KEY, guest TEXT NOT NULL REFERENCES guests(id), coin TEXT NOT NULL,
 direction TEXT NOT NULL, ai TEXT, price REAL NOT NULL, due INTEGER NOT NULL, horizon INTEGER NOT NULL, retry_after INTEGER NOT NULL DEFAULT 0, result TEXT);
CREATE UNIQUE INDEX pending_pick ON predictions(guest,coin,horizon) WHERE result IS NULL;
CREATE INDEX settlement ON predictions(result,due);
CREATE TABLE alerts (id INTEGER PRIMARY KEY, guest TEXT NOT NULL REFERENCES guests(id), coin TEXT NOT NULL, frame TEXT NOT NULL,
 metric TEXT NOT NULL, op TEXT NOT NULL, target REAL NOT NULL, triggered INTEGER);
CREATE INDEX open_alerts ON alerts(triggered,id);
CREATE TABLE request_windows (client TEXT NOT NULL, minute INTEGER NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY(minute,client));
