# Production release

A push to main or a manual run of **Deploy Worker and GitHub Pages** runs the application checks, builds the Worker assets, resolves the configured D1 database by name, applies migrations and deploys the Worker. The workflow checks the live market snapshot before it publishes the GitHub Pages build.

Set the repository Actions secret `CLOUDFLARE_API_TOKEN` for the account in `wrangler.toml`. The credential must support Worker deployment, the configured bindings, and D1 discovery, creation and migration. Optional news credentials remain Worker secrets.

To release from a signed-in workstation, use Node 22 or later and run the same Worker release command from the repository root.

```sh
npm ci
npx wrangler login
npm run release:worker
```

If the configured database already exists, the release uses it. A missing database is created using the configured name. The temporary Wrangler configuration contains the resolved UUID and uses the existing KV namespace. After repairing a missing credential or a temporary provider outage, rerun the failed workflow to complete Pages publication.
