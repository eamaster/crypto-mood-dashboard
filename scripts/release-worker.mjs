import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { writeFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { experimental_readRawConfig } from "wrangler";
import { marketPath, productionOrigin } from "../src/config/deployment.js";

const require = createRequire(import.meta.url);
const manifest = require.resolve("wrangler/package.json");
const cli = resolve(dirname(manifest), require(manifest).bin.wrangler);
function wrangler(args, capture = false) {
  return execFileSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
  });
}
const { rawConfig } = experimental_readRawConfig({ config: "wrangler.toml" });
const database = rawConfig.d1_databases.find((entry) => entry.binding === "DB");
function findDatabase() {
  const databases = JSON.parse(wrangler(["d1", "list", "--json"], true));
  return databases.find((entry) => entry.name === database.database_name);
}

if (!database.database_id) {
  let existing = findDatabase();
  if (!existing) {
    wrangler(["d1", "create", database.database_name, "--no-update-config"]);
    existing = findDatabase();
  }
  if (!existing?.uuid) throw new Error("Unable to resolve the configured D1 database UUID.");
  database.database_id = existing.uuid;
}

// Keeping the generated config beside wrangler.toml preserves relative asset and migration paths.
const config = resolve(".wrangler-release-" + randomUUID() + ".json");
const secretsFile = resolve(".wrangler-push-" + randomUUID() + ".json");
try {
  await writeFile(config, JSON.stringify(rawConfig), { flag: "wx" });
  wrangler(["deploy", "--dry-run", "--config", config]);
  wrangler(["d1", "migrations", "apply", database.binding, "--remote", "--config", config]);
  const secrets = JSON.parse(wrangler(["secret", "list", "--config", config], true));
  const deploy = ["deploy", "--config", config];
  if (!secrets.some(secret => secret.name === "CHAT_PUSH_JWK")) {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    await writeFile(secretsFile, JSON.stringify({ CHAT_PUSH_JWK: JSON.stringify(privateKey.export({format:"jwk"})) }), {mode:0o600, flag:"wx"});
    deploy.push("--secrets-file", secretsFile);
  }
  wrangler(deploy);
} finally {
  await Promise.all([config, secretsFile].map(file => rm(file, {force:true})));
}

const url = new URL(marketPath("bitcoin", "7D"), productionOrigin);
for (let attempt = 1; ; attempt++) {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(50000) });
    if (!response.ok) throw new Error("Market API returned HTTP " + response.status);
    const data = await response.json();
    if (data.coin !== "bitcoin" || data.frame !== "7D" || !(data.price?.price > 0) ||
        !Number.isFinite(data.ta?.rsi) || !data.candles?.length || !data.signal?.label ||
        !Number.isFinite(data.asOf) || !["BUY", "SELL", "WAIT"].includes(data.plan?.action) ||
        !data.plan.reason || !Number.isFinite(data.plan.nextClose))
      throw new Error("Market API returned an incompatible snapshot.");
    console.log("Verified production market snapshot from " + data.source);
    break;
  } catch (error) {
    if (attempt === 4) throw error;
    console.warn(error.message);
    await delay(5000);
  }
}
