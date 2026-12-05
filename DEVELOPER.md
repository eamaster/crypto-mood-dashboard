# Development

The original API exposed coins, price, history, news, sentiment, sentiment summary, three AI analysis routes, OHLC and an administrative legacy-cache purge. A static copy duplicated the entire Worker. The old technical analysis page calculated adaptive periods locally and the OHLC endpoint constructed synthetic candles.

The Worker now owns market observations. Kraken and Coinbase supply USD candles and quotes. Feature windows use contiguous, completed candles including warmup history. The live tick is separate from the last candle. Chart intervals are 15 minutes for 24H, one hour for 7D and one day for 30D. Missing inputs are displayed explicitly. A market outage prevents paper fills. The dual-axis chart plots sentiment only in intervals that contain timestamped headlines.

- src/config defines the supported markets, windows, points, models and cache durations.
- src/core holds the pure indicator, candle and consensus functions.
- src/worker validates requests, calls providers and operates the transactional ledger. Public snapshot aliases are /api/market, /api/ta and /api/ai/predict. Private APIs use /api/guest, /api/portfolio, /api/points and /api/alerts.
- src/ui provides the shared market view, chart, controls and client state. SvelteKit routes preserve existing module URLs.
- migrations defines the D1 schema. Paper cash and cost basis use cents. Average-cost sales and database constraints are applied in the same transaction as the trade. Each order has an idempotency key. Recovery rotates the session and leaves only credential hashes in storage.
- Predictions settle at the first completed quarter-hour at or after expiry. A tie earns zero points and missed historical observations can void a prediction. Rewards use unique event keys. Anonymous leaderboard IDs are unrelated to session credentials.
- Rate limiting uses atomic counters in D1 and caches blocked windows in RATE_LIMIT_KV. This avoids concurrent same-key KV writes on every API request.
