<script>
  import { onMount, tick } from "svelte";
  import AssetField from "../../ui/AssetField.svelte";
  import Timeframes from "../../ui/Timeframes.svelte";
  import {
    guest,
    api,
    loadGuest,

    coin,
    frame,
    start,
  } from "../../ui/state";
  import { guide, refreshGuide } from "../../ui/market-guide";
  import { priceLabel } from "../../ui/market-display";
  import { priceTrigger } from "../../core/market-guide";
  import { SUPPORTED_COINS } from "../../config/constants";
  import { accountHref } from "../../lib/config";
  import PushNotifications from "../../ui/PushNotifications.svelte";

  let metric = "price",
    op = "<",
    target,
    working = false,
    feedback = "";
  $: asset = SUPPORTED_COINS[$coin];
  $: observation = $guide.data;
  $: below = op === "<";
  $: price = metric === "price";
  $: current = price ? observation?.price.price : observation?.rsi;
  $: suggestion = price
    ? priceTrigger(observation, below)?.price
    : below
      ? observation?.rsiLow
      : observation?.rsiHigh;
  $: suggested = price ? suggestion : Number(suggestion?.toFixed(2));
  $: invalidRsi = !price && (target > 100 || (!below && target === 100));
  $: alreadyMet = target > 0 && (below ? current < target : current > target);
  $: alerts = $guest?.alerts ?? [];
  $: active = alerts.filter((a) => !a.triggered).length;
  $: reset($coin, $frame, metric, op);
  function reset() {
    target = undefined;
    feedback = "";
  }
  onMount(() => {
    const params = new URLSearchParams(location.search);
    const limit = Number(params.get("target"));
    const condition = params.get("op");
    if (params.get("coin") !== $coin || !["<", ">"].includes(condition) ||
        !Number.isFinite(limit) || limit <= 0) return;
    op = condition;
    tick().then(() => {
      if (params.get("coin") === $coin) target = limit;
    });
  });
  const format = (value, kind) =>
    kind === "price" ? priceLabel(value) : String(value);
  async function update(id) {
    if (working) return;
    const order = { coin: $coin, frame: $frame, metric, op, target };
    working = true;
    feedback = "";
    try {
      if (!$guest) await start();
      if (!$guest) return;
      if (id != null) {
        await api("/api/alerts/delete", { id });
        feedback = "Alert removed.";
      } else {
        await api("/api/alerts/create", order);
        feedback = SUPPORTED_COINS[order.coin].symbol + " alert created.";
        target = undefined;
      }
      await loadGuest();
    } catch (e) {
      feedback = e.message;
      if (e.status === 409) await loadGuest();
    } finally {
      working = false;
    }
  }
</script>

<svelte:head><title>Market alerts · Crypto Mood</title></svelte:head>
<div class="page-heading">
  <h1>Market alerts</h1>
  <Timeframes disabled={working} />
</div>
<div class="market-grid">
  <section class="surface">
    <h2>New alert</h2>
    <form on:submit|preventDefault={() => update()}>
      <AssetField disabled={working} />
      <label
        >Alert on<select bind:value={metric} disabled={working}>
          <option value="price">Price (USD)</option><option value="rsi"
            >RSI (14) · {$frame}</option
          >
        </select></label
      >
      <label
        >Condition<select bind:value={op} disabled={working}>
          <option value="<">Below</option><option value=">">Above</option>
        </select></label
      >
      <label
        >Threshold {price ? "(USD)" : "(RSI)"}<input
          type="number"
          required
          inputmode="decimal"
          min="0"
          max={price ? undefined : 100}
          step="any"
          bind:value={target}
          disabled={working}
        /></label
      >
      <div class="tools">
        {#if suggested > 0 && (price || suggested < 100) && (below ? suggested < current : suggested > current)}
          <button
            type="button"
            disabled={working}
            on:click={() => (target = suggested)}
            >Use {format(suggested, metric)}</button
          >
        {/if}
        <button
          class="primary"
          disabled={working || !(target > 0) || invalidRsi}>Create alert</button
        >
      </div>
    </form>
    {#if invalidRsi}<p class="warning">
        RSI can never exceed 100. Pick a lower threshold.
      </p>
    {:else if alreadyMet}<p class="warning">
        The current value already meets this condition. The next check may
        trigger it.
      </p>{/if}
    <p role="status">{feedback}</p>
  </section>
  <section class="surface reference">
    <div class="section-title">
      <h2>{asset.name} · {$frame}</h2>
      <button on:click={refreshGuide}>Refresh levels</button>
    </div>
    {#if observation}
      <div class="line">
        <span>Price</span><strong>{priceLabel(observation.price.price)}</strong>
      </div>
      <div class="line">
        <span>RSI (14)</span><strong>{observation.rsi.toFixed(2)}</strong>
      </div>
      <small
        >{observation.price.source} quote · {new Date(
          observation.price.timestampMs,
        ).toLocaleTimeString()}</small
      >
    {:else}<p role="status">{$guide.status}</p>{/if}
    <p>Checks run every five minutes. Each alert fires once.</p>
    {#if $guest}
      {#key $guest.memberId}<PushNotifications topic="alerts" />{/key}
    {:else}
      <p>
        <a href={accountHref}>Sign in</a> or start a guest session to enable notifications
        on this device.
      </p>
    {/if}
  </section>
</div>
{#if $guest}
  <section class="surface">
    <div class="section-title">
      <h2>Your alerts</h2>
      <span>{active} active · {alerts.length - active} triggered</span>
    </div>
    {#each alerts as alert (alert.id)}
      <div class="alert-row">
        <div>
          <strong
            >{SUPPORTED_COINS[alert.coin].symbol} · {alert.metric === "price"
              ? "Price"
              : "RSI (14) · " + alert.frame}</strong
          >
          <div>
            {alert.op === "<" ? "Below" : "Above"}
            {format(alert.target, alert.metric)}
          </div>
        </div>
        <div>
          <strong class:triggered={alert.triggered} class="state"
            >{alert.triggered ? "Triggered" : "Active"}</strong
          >
          {#if alert.triggered}<small
              >{new Date(alert.triggered).toLocaleString()}</small
            >{/if}
        </div>
        <button
          disabled={working}
          aria-label={"Remove " +
            alert.coin +
            " " +
            alert.metric +
            " alert at " +
            alert.target}
          on:click={() => update(alert.id)}>Remove</button
        >
      </div>
    {:else}<p class="muted">Your first alert will appear here.</p>{/each}
  </section>
{/if}

<style>
  form,
  label,
  .alert-row {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
  }
  form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  form :is(select, input) {
    width: 100%;
    min-width: 0;
  }
  button,
  input,
  select,
  .reference :global(button) {
    min-height: 44px;
  }
  .tools {
    grid-column: 1/-1;
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .tools button {
    flex: 1;
  }
  .reference {
    border-top: 3px solid var(--blue);
  }
  .reference small {
    display: block;
    margin-top: 0.55rem;
  }
  .alert-row {
    grid-template-columns: 1fr 1fr auto;
    align-items: center;
    border-top: 1px solid var(--line);
    padding: 1rem 0;
    overflow-wrap: anywhere;
  }
  .state {
    color: var(--accent);
    display: block;
  }
  .warning,
  .triggered {
    color: var(--amber);
  }
  [role="status"]:empty {
    margin: 0;
  }
  @media (max-width: 540px) {
    form {
      grid-template-columns: 1fr;
    }
    .alert-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .alert-row button {
      grid-column: 2;
      grid-row: 1/3;
    }
  }
</style>
