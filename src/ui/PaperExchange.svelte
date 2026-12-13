<script>
  import { page } from "$app/stores";
  import AssetField from "./AssetField.svelte";
  import { accountHref } from "../lib/config";
  import {
    guest,
    frame,
    coin,
    guestAction,
    money,
    loadGuest,
    api,
  } from "./state";
  import { onMount } from "svelte";
  import {
    maxBuyQuantity,
    orderCents,
    fillCosts,
    unitsPerCoin,
    quantityForCash,
  } from "../core/orders";
  import { SUPPORTED_COINS, settings } from "../config/constants";
  let side = $page.url.searchParams.get("side") === "sell" ? "sell" : "buy",
    denomination = "cash",
    entered,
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
      if (!document.hidden) loadQuote($coin);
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
  $: if (mounted) loadQuote($coin);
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
  async function trade() {
    if (working || !tick || problem || !(quantity > 0)) return;
    tradeMessage = "";
    orderKey ||= crypto.randomUUID();
    const order = {
      coin: $coin,
      frame: $frame,
      side,
      key: orderKey,
      ...(cashMode ? { cashCents: cents } : { quantity }),
    };
    working = true;
    try {
      const receipt = await guestAction("portfolio/trade", order);
      orderKey = "";
      entered = undefined;
      tradeMessage =
        "Filled " +
        receipt.quantity +
        " " +
        SUPPORTED_COINS[order.coin].symbol +
        " for " +
        money(receipt.amount) +
        " virtual USDT.";
    } catch (e) {
      tradeMessage = e.message;
      if (e.status === 409) await Promise.all([loadGuest(), loadQuote($coin)]);
    } finally {
      working = false;
    }
  }
  $: resetKey(side, denomination, entered, $coin);
  function resetKey() {
    orderKey = "";
  }
</script>

<form class="exchange" on:submit|preventDefault={trade}>
  <AssetField disabled={working} />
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
    · includes {money(fillCosts(side, quantity, tick.price).fee / 100)} paper commission
  </p>{/if}
{#if quoteError}<p>
    {quoteError}
    <button on:click={() => loadQuote($coin)}>Retry quote</button>
  </p>{/if}
<p role="status">{problem || tradeMessage}</p>
{#if $guest?.history.length && !$guest.username}<a
    class="pill"
    href={accountHref + "?mode=save"}>Save my portfolio</a
  >{/if}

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
