<script>
  import AssetField from "./AssetField.svelte";
  import Timeframes from "./Timeframes.svelte";
  import { onDestroy } from "svelte";
  import { coin, frame, api, money } from "./state";
  import { guide, refreshGuide } from "./market-guide";
  import { practice } from "../config/practice";
  import { marketPath } from "../config/deployment";
  import { SUPPORTED_COINS, settings } from "../config/constants";
  import { ruleDraft, capacityCents } from "../core/market-guide";
  export let user, busy, arm;
  let side = "buy",
    threshold,
    value,
    editedPrice = false,
    editedSize = false;
  let outlook = "",
    aiStatus = "",
    aiRequest;
  function resetSelection() {
    aiRequest?.abort();
    aiRequest = null;
    outlook = aiStatus = "";
    editedPrice = editedSize = false;
    threshold = value = undefined;
  }
  $: resetSelection($coin, $frame, side);
  $: observation =
    $guide.data?.coin === $coin && $guide.data?.frame === $frame
      ? $guide.data
      : null;
  $: draft = ruleDraft(observation, side, user);
  function apply(draft, reset = false) {
    if (!draft) return;
    if (reset) editedPrice = editedSize = false;
    if (!editedPrice) threshold = draft?.price;
    if (!editedSize) value = draft?.value;
  }
  $: apply(draft);
  $: available = Math.min(
    practice.maxBotCash * 100,
    capacityCents(side, user, $coin, threshold),
  );
  $: cents = Math.round(value * 100);
  $: ready =
    (draft || (editedPrice && editedSize)) &&
    !problem &&
    threshold > 0 &&
    cents >= practice.minBotCents;
  $: problem =
    side === "sell" &&
    !user.holdings.some((p) => p.coin === $coin && p.quantity > 0)
      ? "You have no " + SUPPORTED_COINS[$coin].symbol + " available to sell."
      : cents > available
        ? "This value exceeds the available paper balance or rule limit."
        : "";
  async function loadOutlook() {
    if (aiRequest) return;
    const controller = new AbortController();
    aiRequest = controller;
    aiStatus = "Loading AI outlook…";
    try {
      const result = await api(
        marketPath($coin, $frame),
        undefined,
        controller.signal,
      );
      if (!controller.signal.aborted) {
        outlook = result.ai?.patternOutlook || "";
        aiStatus = outlook ? "" : "AI context is currently unavailable.";
      }
    } catch {
      if (!controller.signal.aborted)
        aiStatus = "AI context is currently unavailable.";
    } finally {
      if (aiRequest === controller) aiRequest = null;
    }
  }
  onDestroy(() => aiRequest?.abort());
  function submit() {
    if (!busy && ready) arm({ coin: $coin, side, threshold, cents });
  }
</script>

<form class="rule-form" on:submit|preventDefault={submit}>
  <div class="fields">
    <AssetField disabled={busy} />
    <label
      >Trigger<select bind:value={side} disabled={busy}
        ><option value="buy">Buy at or below</option><option value="sell"
          >Sell at or above</option
        ></select
      ></label
    >
  </div>
  <div class="observation">
    <div class="draft-title">
      <strong>Market draft</strong>
      <Timeframes disabled={busy} />
    </div>
    {#if observation}
      <span
        >{observation.price.source} quote {money(observation.price.price)} · {new Date(
          observation.price.timestampMs,
        ).toLocaleTimeString()}</span
      >
      {#if draft}<span
          >{draft.basis} · {settings.levelCandles} completed candles. Suggested size
          uses {practice.draftShare * 100}% of {side === "buy"
            ? "available cash"
            : "net sale value"}, up to {money(practice.maxBotCash)}.</span
        >
      {:else}<span
          >The latest candles give no distinct trigger on this side.</span
        >{/if}
    {:else}<span role="status">{$guide.status}</span>{/if}
    <div class="tools">
      <button type="button" disabled={busy} on:click={refreshGuide}
        >Refresh levels</button
      >
      {#if draft && (editedPrice || editedSize)}<button
          type="button"
          on:click={() => apply(draft, true)}>Use market draft</button
        >{/if}
    </div>
  </div>
  <div class="fields">
    <label
      >Trigger price in USD<input
        required
        type="number"
        inputmode="decimal"
        min="0"
        step="any"
        bind:value={threshold}
        on:input={() => (editedPrice = true)}
      /></label
    >
    <label
      >Order value in virtual USDT<input
        required
        type="number"
        inputmode="decimal"
        min={practice.minBotCents / 100}
        max={practice.maxBotCash}
        step=".01"
        bind:value
        on:input={() => (editedSize = true)}
      /></label
    >
  </div>
  {#if problem}<small role="status">{problem}</small>{/if}
  <details>
    <summary>AI market context</summary>
    {#if observation?.outlook || outlook}<p>
        {observation?.outlook || outlook}
      </p>
    {:else}<button type="button" disabled={!!aiRequest} on:click={loadOutlook}
        >Load AI outlook</button
      >{/if}
    {#if aiStatus}<small role="status">{aiStatus}</small>{/if}
  </details>
  <button class="primary" disabled={busy || !ready}>Arm paper rule</button>
</form>

<style>
  .rule-form,
  label,
  .observation {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
  }
  .rule-form {
    gap: 1rem;
  }
  .fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr));
    gap: 0.75rem;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
  }
  .observation {
    background: color-mix(in srgb, var(--accent) 7%, var(--panel));
    border-inline-start: 3px solid var(--accent);
    padding: 0.75rem 0.9rem;
    border-radius: 0.5rem;
  }
  .observation span {
    color: var(--quiet);
    font-size: 0.88rem;
  }
  .draft-title {
    justify-content: space-between;
    align-items: center;
  }
  .draft-title,
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  button,
  input,
  select {
    min-height: 44px;
  }
  summary {
    cursor: pointer;
    color: var(--accent);
  }
</style>
