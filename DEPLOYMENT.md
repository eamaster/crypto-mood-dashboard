# Deploy the Worker

Use Node 22 or later. From the repository root, authenticate Wrangler to account 767ce92674d0bd477eef696c995faf16 and build the Worker assets.

```sh
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler d1 list
```

If crypto-mood-dashboard does not already exist, create it once.

```sh
npx wrangler d1 create crypto-mood-dashboard
```

Copy the returned database UUID into the existing [[d1_databases]] section of wrangler.toml as database_id. Preserve the existing RATE_LIMIT_KV namespace ID. To enable headlines, set NEWSAPI_KEY with Wrangler. Model selection can be overridden through AI_PRIMARY and AI_FALLBACK Worker variables. Check model access and billing in the target account.

```sh
npx wrangler secret put NEWSAPI_KEY
npx wrangler d1 migrations apply DB --local
npm test -- --run
npm run build
npx wrangler deploy --dry-run
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

Open https://crypto-mood-dashboard-production.smah0085.workers.dev and verify a current quote, model outlook, guest creation and a paper order. Cron runs every five minutes. Logs and traces are enabled. GitHub Pages uses PAGES_BUILD=1 and does not deploy the Worker.
