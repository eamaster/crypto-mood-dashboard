# Crypto Mood Dashboard

Follow crypto markets, compare technical signals with news and AI, and practice trading with a virtual portfolio. Open the [full dashboard](https://crypto-mood-dashboard-production.smah0085.workers.dev/) for guest features or the [public market dashboard](https://hesam.me/crypto-mood-dashboard/) on GitHub Pages.

## Using the dashboard

- **Market and technical analysis.** Select a coin and a 24-hour, 7-day or 30-day window. Charts use completed 15-minute, hourly or daily exchange candles respectively, with extra history for Wilder RSI(14), SMA(20/50) and Bollinger Bands(20, 2). The current quote can differ from the last candle close. News scores appear only in intervals with observed headlines.
- **Consensus.** Inspect contributions from trend, momentum, candle patterns, news and Workers AI. Missing and neutral inputs abstain. Google News, CoinDesk, Cointelegraph, crypto.news, BeInCrypto and optional NewsAPI run concurrently. The newest 20 matching titles from the past 24 hours are deduplicated by title and link before scoring. Feeds refresh after five minutes, or one minute for empty results. A changed set of titles invalidates the cached model vote. Model output is validated, and price levels are computed from exchange candles.
- **Trading signal.** The card beside the chart shows **Buy setup**, **Sell setup** or **Wait** for the selected asset and candle interval. Check the reason, range and next close in your local time. Expand the AI outlook to compare the model’s directional vote with the measured prices, pattern, RSI and news tone. **Review** opens a blank paper order with the asset and side selected. A sell is an exit from a holding. **Set alert** prefills a price reminder. Both require confirmation.
- **Recent headlines.** Browse five stories at a time, filter by keyword tone, expand a publisher brief when available or open the original article. Filters affect only what you read. The chart and signal keep the full feed.
- **Paper trading.** Start a guest session and save its recovery code. The starting balance is 10,000 virtual USDT, with USD exchange quotes valued at parity. Enter a cash amount or a quantity in coins. The form shows estimated cost or proceeds, the available balance, and a **Use maximum** control. The Worker checks the execution quote and available funds or holdings when it books an order. The portfolio shows cash, average-cost P&L, allocation and trade history.
- **Optional account.** Choose **Sign in → Save this guest portfolio** to attach a username and password to the current portfolio. The **Sign in** link on both sites opens the secure sign-in form directly. Use your saved credentials, or **Use recovery code** if you forgot either credential. Recovery displays the username and issues a new code. Save the new code before dismissing it. Use the same username and password on your phone and desktop. Sign-out ends the current device session. Recovery invalidates all prior sessions. Passwords use individually salted scrypt hashes. Username and IP sign-in limits apply.
- **Community chat.** Open **Chats** on mobile to see **Direct**, **Spaces**, **News** and **Settings**. Edit your public @ID and manage chat notifications in **Settings**. Guests and saved accounts can search the latest 60 messages, quote a reply and send text or emoji. Conversations refresh while visible. Messages expire after 30 days.
- **Pattern quest.** Choose Higher or Lower over 1, 4 or 24 hours. Saving locks the current quote. You can have one pending pick per asset and horizon. The first quarter-hour close at or after the horizon determines the result. A tie earns no points and a missing observation is retried before the pick is voided. Confirm a matching pattern for a separate reward. Portfolio shows the outcome and points earned. GitHub Pages passes the draft to the full dashboard for confirmation.
- **Alerts.** The five-minute schedule checks both alerts and eligible predictions. In **Alerts**, choose the asset, timeframe and direction. Compare your threshold with the current price or RSI and optionally use a recent level. Each alert fires once. Price thresholds apply to the asset across timeframes. RSI thresholds follow the selected timeframe. The leaderboard uses anonymous guest identifiers.

## Install and use offline

Open the full dashboard over HTTPS. Choose **Install app** in a compatible desktop or Android browser, or **Share → Add to Home Screen** in Safari on iPhone. The app opens in a standalone window. GitHub Pages installs under its own project path and opens the Worker for guest actions.

**Notifications** are optional on each device. Choose **Enable market alert notifications** on Alerts or **Enable chat notifications** in Chat settings. Allow browser notifications when prompted. Use **Send test notification** for each topic. The device reports when the push service accepts the request and whether the browser could show the test while the panel is open. Reconnect if the subscription has changed. On iOS or iPadOS, add the full dashboard to the Home Screen and open it there. Turning one topic off preserves the other. Chat includes new posts by other people on the Market floor, direct messages, joined groups and channels. News feed updates do not send chat notifications. The five-minute check groups new alerts and messages separately, retries transient delivery failures and retires expired subscriptions. Notification previews omit prices, thresholds, chat text and identities. Tap to open the corresponding page. Check Alerts for active and triggered rules even if Web Push is unsupported, denied or delayed. The release script provisions a stable `CHAT_PUSH_JWK` secret on first deployment.

After the first online visit completes, reopening the app offline shows a reconnect screen. Live prices, portfolio access and order submission require connectivity. The service worker caches public application assets only. Guest credentials, portfolio responses and pending trades stay out of its cache.

## Development

Use the Node version in [.node-version](.node-version). From the repository root:

```sh
npm ci
npm run check
npm test -- --run
npm run build
npx wrangler d1 migrations apply DB --local
npx wrangler dev
```

Open the local address printed by Wrangler for the built frontend and API together. Rebuild after frontend edits. Use `npm run dev` for the Vite frontend development server. To check the Pages build on a POSIX shell, run `PAGES_BUILD=1 npm run build`. Build again without that variable before previewing the Worker. The built app registers its service worker over HTTPS or localhost.

| Location | Responsibility |
| --- | --- |
| `src/config/` | Supported markets, timeframes, reward rules, model defaults, cache durations and deployment URLs |
| `src/core/` | Technical indicators, patterns, consensus, order sizing and rounding |
| `src/worker/` | Request validation, Kraken/Coinbase data, news, AI forecasts, guest sessions, portfolios and scheduled processing |
| `src/ui/` and `src/routes/` | Shared chart, guest controls, application state and SvelteKit pages |
| `src/service-worker.js` and `static/` | Versioned public asset cache, install manifest, icons and offline screen |
| `migrations/` | D1 schema, trade ledger and transaction triggers |

`/api/market`, `/api/ta` and `/api/ai/predict` share the market snapshot. `/api/market/guide` reuses the same candles, quotes, levels, RSI and any cached AI outlook without fetching news or generating a new forecast. Guest, portfolio, points and alerts use their matching `/api/` routes on the Worker origin. Cash and cost basis are stored in cents, and coin quantities use eight decimal places. Each order has an idempotency key. D1 applies the trade and balance changes in one transaction. Recovery rotates the guest session.

The signal in `src/core/trade-plan.js` uses a conservative simulation rule. SMA20 versus SMA50 must agree with the weighted consensus and at least one of momentum, the latest candle pattern, news or AI. Between RSI 30 and 70, a rising close above the previous close with RSI above 50 confirms upward momentum. A falling close with RSI below 50 confirms downward momentum. Outside this interval the RSI vote is contrarian. Opposing momentum or a contrary pattern blocks the setup. When news and AI disagree, momentum or a current candle pattern must confirm the trend. The model vote is scaled by reported confidence, which is not a calibrated probability. An out-of-range quote or close takes priority in the explanation. Both the last completed close and the current quote must be on the corresponding side of SMA20 and within the overlap of the 20-candle trading range and Bollinger Bands. The model returns only a direction and a confidence percentage. The server calculates the numeric levels and writes the comparisons directly from the current snapshot. AI has one vote and cannot execute an order. This rule has no demonstrated forecasting accuracy or guarantee of profit.

The dashboard falls back to **Wait** when the quote expires, the next candle is due, the data is incomplete or a refresh fails. On a failed refresh the last chart stays visible. Alert drafts use the same precision as displayed levels. A price alert can trigger before the candle closes.

The latest-pattern card scans completed candles in the displayed timeframe and shows the matching candle’s timestamp. The consensus pattern vote uses only the latest completed candle. Pattern confirmations are checked against the displayed match on the server.

## Cloudflare deployment and releases

The [Wrangler configuration](wrangler.toml) defines the deployment account and Worker, the five-minute schedule, logs, traces and three bindings. `DB` stores guest and trading data. The edge cache stores public candles and quotes. `RATE_LIMIT_KV` shares news, forecasts and blocked rate-limit windows. Successful upstream results remain usable when cache writes fail. D1 enforces request limits. `AI` runs forecasts. An optional `NEWSAPI_KEY` belongs in Worker secrets or a local `.dev.vars` file. See the [security policy](SECURITY.md) for handling exposed credentials.

For GitHub Actions, set the repository secret `CLOUDFLARE_API_TOKEN` with access to deploy the configured Worker and discover, create and migrate D1 in its account. Set the Pages publishing source to GitHub Actions. The [deployment workflow](.github/workflows/deploy.yml) checks the app, builds Worker assets, resolves or creates D1 by its configured name, applies migrations, deploys and verifies a live market snapshot before publishing Pages. To run the Worker release from a signed-in development machine:

```sh
npx wrangler login
npm run release:worker
```

For a versioned release, update the package version and lockfile together with `npm version <version> --no-git-tag-version`. Merge the change into main. After both deployments succeed, the workflow publishes a GitHub Release tagged at the deployed commit. [Releases](https://github.com/eamaster/crypto-mood-dashboard/releases) · [Workflow runs](https://github.com/eamaster/crypto-mood-dashboard/actions)

### Trading conversations and paper wallet

Account and Chat show the same public ID control. Saved accounts can select **Use @username publicly** to share their sign-in name, subject to availability. Existing aliases stay private from the sign-in identity until the owner makes that choice.

The Market floor is a shared conversation. Open a member’s public ID under Direct messages for a two-person conversation. Only its participants can read it. Authors can edit or delete their messages. Quoted replies reflect edits and lose the quote when the original is removed. Use **Discuss** from a market chart to attach its ticker, or select a ticker in the composer. Readers can open the matching paper-order form.

The paper wallet shows virtual buying power, holdings and the latest 100 trade cash movements with their post-fill balances. It uses the portfolio ledger. All funds are simulated.

The Menu drawer exposes every tool, highlights the current page and closes with Escape or a tap outside. The Modules hub, drawer and pinned navigation use the catalog in `src/config/modules.js`. Add a route there when it should appear in discovery. The sentiment analyzer scores pasted headlines locally using the same keyword function as the market API. **Load headlines** retrieves recent news for the selected coin.

Paper orders accept a cash value in virtual USDT or a coin quantity. The preview uses the latest displayed quote. The server converts cash instructions at the fill price, rounds to tradable units, and books both sides in the existing wallet ledger. USD quotes use the simulator’s one-to-one USDT convention.

Open **Spaces** to join groups or channels. Use **+ New space** to create a public discussion group or a broadcast channel where only the owner can post. Under **News**, search by asset or symbol and subscribe to a feed. Each article appears as a separate message with a publisher, time, short excerpt and source link. A headline stands alone when the feed supplies no distinct excerpt. Memberships follow the account across devices.

### Account, points and paper automation

Account shows private, optional self-reported name and country of residence and a removable profile photo. Images are cropped and re-encoded on the device. These details do not establish verified identity. The chat handle remains public.

The header and quest show spendable points. Account shows the lifetime, redeemed and available balances. Lifetime points determine rank and leaderboard position. Each UTC day a visible account can earn 2 points for checking in and 3 more when equity is above starting cash. Missing a day breaks the streak on the next check-in. The first manual fill earns 10 points once. Each distinct pattern on an asset, timeframe and candle earns 5 points once. Correct predictions earn 10 points plus 5 for opposing a directional AI vote recorded at submission. This compares directions, even if the model and prediction horizons differ. Ties, misses and void results earn zero.

A saved account can spend 25 available points for seven days of practice automation without reducing its lifetime score. Previous awards are retained.

**Market drafts.** A practice pass unlocks editable suggestions. Select an asset, side and timeframe. The buy trigger uses the lowest low of the last 20 completed candles, and the sell trigger uses the highest high. If the quote has crossed that level, the draft offsets it by one average high–low range. A stale quote or missing usable level leaves manual entry available. The proposed size is 10% of available cash or estimated net sale proceeds at the trigger price, rounded down to cents and capped at 100 virtual USDT. Refreshing levels preserves edits. **Use market draft** resets the fields. Optional AI context describes market conditions. It cannot set the order value or arm a rule. These are simulator defaults with no guarantee of profit.

The bot checks one user-defined price trigger on the existing five-minute schedule. Each armed rule can execute one buy or sell up to 100 virtual USDT. Stop it in Account. Filled and unfilled rules require manual rearming. The pass expires, quotes can move between checks, and insufficient balances prevent execution. Bots use the same ledger and constraints as manual trades. New simulated fills charge 0.10% on gross value rounded up to a cent. Buy costs include the commission, and sell proceeds are net of commission. Historical fills have a zero fee.

Crypto.com Pay checkout is optional and **sandbox only**. Register the Worker return domain in a test merchant dashboard, configure the Worker secret `CRYPTOPAY_TEST_KEY` and a positive integer `PRACTICE_PASS_USD_CENTS` in the test environment. Open Account to start checkout. The scheduler retrieves the provider payment and checks the order ID, payment ID, amount, currency and successful status before granting access. An unconfigured deployment offers points redemption only. Paper fees are virtual. Real billing, exchange execution and verified KYC require separate production integrations.

### Support this project

If the dashboard helps you practice trading, [star the repository on GitHub](https://github.com/eamaster/crypto-mood-dashboard) so others can find it.

Voluntary contributions help maintain the market feeds and paper-trading tools. The hosted NOWPayments page lists **Dreamwebapp** as the recipient. Contributions are separate from practice passes and virtual balances. They grant no extra features or services.

[Support this project](https://nowpayments.io/donation/hesam_innovation)
