<script>
  import {
    guest,
    frame,
    coin,
    notice,
    money,
    loadGuest,
    api,
    start,
  } from "./state";
  import { base } from "$app/paths";
  import { onMount } from "svelte";
  import {
    maxBuyQuantity,
    orderCents,
    fillCosts,
    unitsPerCoin,
    quantityForCash,
  } from "../core/orders";
  import { SUPPORTED_COINS, settings } from "../config/constants";
  export let mode,
    snapshot = null;
  let side = "buy",
    denomination = "cash",
    entered,
    metric = "price",
    op = "<",
    target,
    direction = "UP",
    hours = 1,
    working = false,
    orderKey = "";
  let mounted = false,
    tick = null,
    quoteError = "",
    tradeMessage = "",
    quoteRequest = 0;
  onMount(() => {
    mounted = true;
    const timer = setInterval(() => {
      if (mode === "trade" && !document.hidden) loadQuote($coin);
    }, settings.marketTTL * 1000);
    return () => {
      clearInterval(timer);
      quoteRequest++;
    };
  });
  async function loadQuote(id) {
    const request = ++quoteRequest;
    if (tick?.coin !== id) tick = null;
    quoteError = "";
    try {
      const next = await api("/price?coin=" + encodeURIComponent(id));
      if (request === quoteRequest) tick = next;
    } catch (e) {
      if (request === quoteRequest) {
        quoteError = e.message;
        tick = null;
      }
    }
  }
  $: if (mounted && mode === "trade") loadQuote($coin);
  $: cash = $guest?.cash ?? settings.startingCash;
  $: held = $guest?.holdings.find((p) => p.coin === $coin)?.quantity ?? 0;
  $: limit = side === "buy" ? maxBuyQuantity(cash, tick?.price) : held;
  $: cashMode = denomination === "cash";
  $: cents = Math.round(entered * 100);
  $: quantity = cashMode ? quantityForCash(side, cents, tick?.price) : entered;
  $: maxEntry = cashMode
    ? side === "buy"
      ? cash
      : orderCents("sell", held, tick?.price) / 100
    : limit;
  $: amount =
    tick && quantity > 0 ? orderCents(side, quantity, tick.price) : null;
  $: problem =
    (quantity > limit || (cashMode && entered > maxEntry)) && tick
      ? side === "buy"
        ? "This buy exceeds your available cash."
        : "This sell exceeds your holdings."
      : amount === 0
        ? "Order must be worth at least one cent."
        : "";
  async function send(path, fields) {
    if (working) return;
    const order = { coin: $coin, frame: $frame, ...fields };
    working = true;
    try {
      if (!$guest) await start();
      if (!$guest) return;
      const receipt = await api("/api/" + path, order);
      orderKey = "";
      await loadGuest();
      if (mode === "trade") {
        entered = undefined;
        tradeMessage =
          "Filled " +
          receipt.quantity +
          " " +
          SUPPORTED_COINS[order.coin].symbol +
          " for " +
          money(receipt.amount) +
          " virtual USDT.";
      } else notice.set("Saved.");
    } catch (e) {
      if (mode === "trade") {
        tradeMessage = e.message;
        if (e.status === 409)
          await Promise.all([loadGuest(), loadQuote($coin)]);
      } else notice.set(e.message);
    } finally {
      working = false;
    }
  }
  function trade() {
    if (!tick || problem || !(quantity > 0)) return;
    tradeMessage = "";
    orderKey ||= crypto.randomUUID();
    return send("portfolio/trade", {
      side,
      ...(cashMode ? { cashCents: cents } : { quantity }),
      key: orderKey,
    });
  }
  $: resetKey(side, denomination, entered, $coin);
  function resetKey() {
    orderKey = "";
  }
</script>

{#if mode === "trade"}<form class="exchange" on:submit|preventDefault={trade}>
    <label
      >Asset<select bind:value={$coin} disabled={working}
        >{#each Object.values(SUPPORTED_COINS) as asset}<option value={asset.id}
            >{asset.name} ({asset.symbol})</option
          >{/each}</select
      ></label
    >
    <label
      >Side<select aria-label="Side" disabled={working} bind:value={side}
        ><option value="buy">Buy</option><option value="sell">Sell</option
        ></select
      ></label
    >
    <label
      >Enter order in<select
        aria-label="Enter order in"
        disabled={working}
        bind:value={denomination}
        on:change={() => (entered = undefined)}
      >
        <option value="cash">Cash value · USDT</option><option value="coin"
          >Coin quantity</option
        >
      </select></label
    >
    <label
      >{cashMode
        ? (side === "buy" ? "Spend" : "Receive") + " · USDT"
        : "Quantity · " + SUPPORTED_COINS[$coin].symbol}
      <input
        type="number"
        inputmode="decimal"
        disabled={working}
        bind:value={entered}
        min={cashMode ? 0.01 : 1 / unitsPerCoin}
        step={cashMode ? 0.01 : 1 / unitsPerCoin}
        placeholder={cashMode ? "0.00" : "0.00000000"}
        required
      />
    </label>
    <button
      type="button"
      disabled={working || !tick || !(maxEntry > 0)}
      on:click={() => (entered = maxEntry)}>Use maximum</button
    >
    <button
      class="primary"
      disabled={working || !tick || !(quantity > 0) || !!problem}
      >Place paper order</button
    >
  </form>
  <p>
    {side === "buy"
      ? "Available cash: " + money(cash)
      : "Available holdings: " + held + " " + SUPPORTED_COINS[$coin].symbol}
    {#if tick}
      · Maximum {limit}
      {SUPPORTED_COINS[$coin].symbol} at {money(tick.price)} per coin{/if}
  </p>
  {#if amount !== null}<p>
      Estimated {quantity}
      {SUPPORTED_COINS[$coin].symbol} · {side === "buy" ? "cost" : "proceeds"}: {money(
        amount / 100,
      )}
      · includes {money(fillCosts(side,quantity,tick.price).fee/100)} paper commission
    </p>{/if}
  {#if quoteError}<p>
      {quoteError}
      <button on:click={() => loadQuote($coin)}>Retry quote</button>
    </p>{/if}
  <p role="status">{problem || tradeMessage}</p>
  {#if $guest?.history.length && !$guest.username}<a
      class="pill"
      href={base + "/account?mode=save"}>Save my portfolio</a
    >{/if}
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
        send("points/pattern", {
          pattern,
          time: snapshot.ta.latestPattern.time,
        })}>Confirm {pattern}</button
    >{/each}
{/if}

<style>
  .exchange {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
    gap: 0.8rem;
    align-items: end;
  }
  .exchange label {
    display: grid;
    gap: 0.3rem;
    min-width: 0;
  }
  .exchange input,
  .exchange select,
  .exchange button {
    width: 100%;
    min-height: 44px;
  }
</style>
