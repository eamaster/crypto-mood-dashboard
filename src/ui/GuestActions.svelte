<script>
  import { guest, frame, coin, notice, money, loadGuest, api, start } from "./state";
  import { base } from "$app/paths";
  import { onMount } from "svelte";
  import { maxBuyQuantity, orderCents, unitsPerCoin } from "../core/orders";
  import { SUPPORTED_COINS, settings } from "../config/constants";
  export let mode,
    snapshot = null;
  let side = "buy",
    quantity,
    metric = "price",
    op = "<",
    target,
    direction = "UP",
    hours = 1,
    working = false,
    orderKey = "";
  let mounted = false, tick = null, quoteError = "", tradeMessage = "", quoteRequest = 0;
  onMount(() => {
    mounted = true;
    const timer = setInterval(() => {
      if (mode === "trade") loadQuote($coin);
    }, settings.marketTTL * 1000);
    return () => { clearInterval(timer); quoteRequest++; };
  });
  async function loadQuote(id) {
    const request = ++quoteRequest;
    if (tick?.coin !== id) tick = null;
    quoteError = "";
    try {
      const next = await api("/price?coin=" + encodeURIComponent(id));
      if (request === quoteRequest) tick = next;
    } catch (e) {
      if (request === quoteRequest) { quoteError = e.message; tick = null; }
    }
  }
  $: if (mounted && mode === "trade") loadQuote($coin);
  $: cash = $guest?.cash ?? settings.startingCash;
  $: held = $guest?.holdings.find((p) => p.coin === $coin)?.quantity ?? 0;
  $: limit = side === "buy" ? maxBuyQuantity(cash, tick?.price) : held;
  $: amount = tick && quantity > 0 ? orderCents(side, quantity, tick.price) : null;
  $: problem = quantity > limit && tick
    ? (side === "buy" ? "This buy exceeds your available cash." : "This sell exceeds your holdings.")
    : amount === 0 ? "Order must be worth at least one cent." : "";
  async function send(path, fields) {
    if (working) return;
    const order = { coin: $coin, frame: $frame, ...fields };
    working = true;
    try {
      if (!$guest) await start();
      if (!$guest) return;
      await api("/api/" + path, order);
      orderKey = "";
      await loadGuest();
      if (mode === "trade") { quantity = undefined; tradeMessage = "Paper order filled."; }
      else notice.set("Saved.");
    } catch (e) {
      if (mode === "trade") {
        tradeMessage = e.message;
        if (e.status === 409) await Promise.all([loadGuest(), loadQuote($coin)]);
      } else notice.set(e.message);
    } finally {
      working = false;
    }
  }
  function trade() {
    if (!tick || problem || !(quantity > 0)) return;
    tradeMessage = "";
    orderKey ||= crypto.randomUUID();
    return send("portfolio/trade", { side, quantity, key: orderKey });
  }
  $: resetKey(side, quantity, $coin);
  function resetKey() {
    orderKey = "";
  }
</script>

{#if mode === "trade"}<form class="actions" on:submit|preventDefault={trade}>
    <label
      >Side<select bind:value={side}
        ><option value="buy">Buy</option><option value="sell">Sell</option
        ></select
      ></label
    >
    <label
      >Quantity · {$coin}<input
        type="number"
        bind:value={quantity}
        min={1 / unitsPerCoin}
        step={1 / unitsPerCoin}
        required
      /></label
    ><button type="button" disabled={working || !tick || !limit} on:click={() => quantity = limit}>Use maximum</button>
    <button class="primary" disabled={working || !tick || !(quantity > 0) || !!problem}>Place paper order</button>
  </form>
  <p>{side === "buy" ? "Available cash: " + money(cash) : "Available holdings: " + held + " " + SUPPORTED_COINS[$coin].symbol}
    {#if tick} · Maximum {limit} {SUPPORTED_COINS[$coin].symbol} at {money(tick.price)} per coin{/if}</p>
  {#if amount !== null}<p>Estimated {side === "buy" ? "cost" : "proceeds"}: {money(amount / 100)}</p>{/if}
  {#if quoteError}<p>{quoteError} <button on:click={() => loadQuote($coin)}>Retry quote</button></p>{/if}
  <p role="status">{problem || tradeMessage}</p>
  {#if $guest?.history.length && !$guest.username}<a class="pill" href={base + "/account?mode=save"}>Save my portfolio</a>{/if}
{:else if mode === "alert"}<form
    class="actions"
    on:submit|preventDefault={() =>
      send("alerts/create", { metric, op, target })}
  >
    <label
      >Alert on<select bind:value={metric}
        ><option value="price">Price (USD)</option><option value="rsi"
          >RSI (14) · {$frame}</option
        ></select
      ></label
    ><label
      >Condition<select bind:value={op}
        ><option value="<">Below</option><option value=">">Above</option
        ></select
      ></label
    >
    <label
      >Threshold<input
        type="number"
        bind:value={target}
        min="0.00000001"
        max={metric === "rsi" ? 100 : undefined}
        step="any"
        required
      /></label
    ><button class="primary" disabled={working}>Create alert</button>
  </form>
{:else}<form
    class="actions"
    on:submit|preventDefault={() =>
      send("points/predict", { hours, direction })}
  >
    <label
      >Direction<select bind:value={direction}
        ><option>UP</option><option>DOWN</option></select
      ></label
    ><label
      >Horizon<select bind:value={hours}
        >{#each settings.horizons as h}<option value={h}>{h} hours</option
          >{/each}</select
      ></label
    ><button class="primary" disabled={working}>Record prediction</button>
  </form>
  <p class="muted">
    Scored at the first quarter-hour close on or after the horizon.
  </p>
  {#each snapshot.ta.latestPattern?.names ?? [] as pattern}<button
      disabled={working}
      on:click={() =>
        send("points/pattern", { pattern, time: snapshot.ta.latestPattern.time })}
      >Confirm {pattern}</button
    >{/each}
{/if}
