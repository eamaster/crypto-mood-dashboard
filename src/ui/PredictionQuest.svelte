<script>
  import { base } from "$app/paths";
  import { SUPPORTED_COINS, settings, frames } from "../config/constants";
  import { marketHref } from "../lib/config";
  import {
    patternEvent,
    settlementTime,
    settlementFrame,
    resultLabel,
  } from "../core/quest";
  import { page } from "$app/stores";
  import { timeLabel, priceLabel } from "./market-display";
  import { guest, guestAction, loadGuest, refresh } from "./state";
  export let snapshot;
  export let expired;
  const { points, horizons } = settings;
  const clues = {
    Doji: "Open and close are nearly equal. Neither side took control.",
    Hammer: "A long lower wick shows that buyers pushed the price back up.",
    "Shooting Star":
      "A long upper wick shows the price fell back from its high.",
    "Bullish Reversal": "The rising candle covers the previous falling body.",
    "Bearish Reversal": "The falling candle covers the previous rising body.",
  };
  const params = $page.url.searchParams;
  const choices = ["UP", "DOWN"];
  const requested = params.get("pick");
  let hours =
      horizons.find((h) => h === Number(params.get("hours"))) ?? horizons[0],
    direction =
      choices.includes(requested) &&
      params.get("coin") === snapshot.coin &&
      params.get("frame") === snapshot.frame
        ? requested
        : "",
    working = "",
    feedback = "",
    failed = false;
  $: symbol = SUPPORTED_COINS[snapshot.coin].symbol;
  $: pattern = snapshot.ta.latestPattern;
  $: pick = $guest?.predictions.find(
    (p) => p.coin === snapshot.coin && p.horizon === hours,
  );
  $: pending = pick && !pick.result;
  $: due = pending
    ? pick.due
    : settlementTime(snapshot.asOf ?? Date.now(), hours);
  $: blocked = expired || !!working;

  async function save(name) {
    if (blocked || (!name && (!direction || pending))) return;
    const { coin, frame } = snapshot;
    if (base) {
      const draft = name ? {} : { hours, pick: direction };
      location.assign(marketHref("/", snapshot, draft) + "#quest");
      return;
    }
    working = name || "pick";
    feedback = "";
    failed = false;
    try {
      if (name) {
        const { awarded } = await guestAction("points/pattern", {
          coin,
          frame,
          time: pattern.time,
          pattern: name,
        });
        feedback = awarded
          ? name + " confirmed · +" + awarded + " pts"
          : "Already credited for this candle.";
      } else {
        const result = await guestAction("points/predict", {
          coin,
          frame,
          hours,
          direction,
        });
        feedback =
          "Saved " +
          symbol +
          " " +
          direction +
          " at " +
          priceLabel(result.price) +
          ". Scoring close · " +
          timeLabel(result.due);
        direction = "";
      }
    } catch (e) {
      failed = true;
      feedback = e.message;
      if (e.status === 409) {
        await loadGuest();
        if (name) refresh();
      }
    } finally {
      working = "";
    }
  }
</script>

<section id="quest" class="surface quest">
  <div class="section-title">
    <h2>Pattern quest</h2>
    <small>{$guest ? $guest.availablePoints + " pts available · " : ""}Practice only · No orders placed</small>
  </div>
  {#if base}<small
      >Review and confirm on the full dashboard to earn points.</small
    >{/if}
  <div class="tasks">
    <div class="task">
      <div class="section-title">
        <h3>Predict {symbol}</h3>
        <b>+{points.correct} pts if correct</b>
      </div>
      <div class="segments" role="group" aria-label="Prediction horizon">
        {#each horizons as value}<button
            aria-pressed={hours === value}
            disabled={!!working}
            on:click={() => {
              hours = value;
              feedback = "";
              direction = "";
            }}>{value}h</button
          >{/each}
      </div>
      {#if pending}
        <div class="pending">
          <b>Pending · {pick.direction} from {priceLabel(pick.price)}</b>
          <p>Scoring close · {timeLabel(due)}</p>
          <a href={marketHref("/portfolio", snapshot) + "#predictions"}
            >View predictions →</a
          >
        </div>
      {:else}
        <p>
          In {hours}
          {hours === 1 ? "hour" : "hours"}, will {symbol} close above or below its
          starting price?
        </p>
        <div class="choice" role="group" aria-label="Price direction">
          {#each choices as move}
            <button
              data-move={move}
              aria-pressed={direction === move}
              disabled={blocked}
              on:click={() => {
                direction = move;
                feedback = "";
              }}>{move === "UP" ? "↗ Higher" : "↘ Lower"}</button
            >
          {/each}
          <button
            class="primary"
            disabled={blocked || !direction}
            on:click={() => save()}
            >{base
              ? "Review prediction ↗"
              : working === "pick"
                ? "Saving…"
                : "Save prediction"}</button
          >
        </div>
        <small
          >Now {priceLabel(snapshot.price.price)} · Estimated scoring close {timeLabel(
            due,
          )}</small
        >
        {#if pick}<small>Last {hours}h pick · {pick.direction === "UP" ? "Higher" : "Lower"} · {resultLabel(pick)}</small
          >{/if}
      {/if}
    </div>
    <div class="task">
      <div class="section-title">
        <h3>Spot the pattern</h3>
        <b>+{points.pattern} pts per match</b>
      </div>
      {#if pattern}
        <small
          >{pattern.time === snapshot.candles.at(-1).time
            ? "Last closed candle"
            : "Earlier candle"} · Opened {timeLabel(pattern.time)}</small
        >
        {#each pattern.names as name}
          {@const claimed = $guest?.patternClaims?.includes(
            patternEvent(snapshot.coin, snapshot.frame, pattern.time, name),
          )}
          <div class="match">
            <strong>{name}</strong>
            <p>{clues[name]}</p>
            {#if claimed}<b>✓ Points collected</b>
            {:else}<button disabled={blocked} on:click={() => save(name)}
                >{base
                  ? "Review pattern ↗"
                  : working === name
                    ? "Checking…"
                    : "Confirm " + name}</button
              >{/if}
          </div>
        {/each}
      {:else}<p>
          No matching candle in this view. Try another timeframe or make a
          prediction.
        </p>{/if}
    </div>
  </div>
  {#if feedback}<p role="status" class:failed>{feedback}</p>{/if}
  {#if expired}<small
      >Waiting for fresh market data before accepting new picks.</small
    >{/if}
  <details>
    <summary>How scoring works</summary>
    <p>
      Your starting price is the quote when you save. The first {frames[
        settlementFrame
      ].minutes}-minute close at or after your horizon decides the result.
      Scoring can take a few minutes.
    </p>
    <p>
      A correct pick earns {points.correct} points, plus {points.beatAI} if the AI
      picked the opposite direction. A tie earns no points. Each matching pattern
      earns points once per asset, timeframe and candle.
    </p>
  </details>
</section>

<style>
  .quest {
    scroll-margin-top: 6rem;
  }
  .quest :is(h2, h3, p) {
    margin: 0;
  }
  .quest h3 {
    font-size: 1.12rem;
  }
  .tasks {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
    gap: 1rem;
    margin: 1rem 0 0;
  }
  .task {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    align-items: stretch;
    background: color-mix(in srgb, var(--bg) 54%, var(--panel));
    padding: clamp(0.85rem, 1.5vw, 1.35rem);
    border-radius: 1rem;
    border: 1px solid var(--line);
  }
  .task .section-title {
    gap: 0.35rem;
  }
  .task b {
    font-size: 0.9rem;
    color: var(--accent);
  }
  .quest .segments button {
    flex: 1;
    min-height: 44px;
  }
  .choice {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .choice button {
    flex: 1 1 6rem;
  }
  .choice .primary {
    flex-grow: 2;
    white-space: nowrap;
  }
  .quest button {
    min-height: 44px;
  }
  .quest button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  [data-move="UP"] {
    --choice: var(--accent);
  }
  [data-move="DOWN"] {
    --choice: var(--negative);
  }
  .choice button[data-move] {
    color: var(--choice);
  }
  .choice button[aria-pressed="true"] {
    border-color: var(--choice);
    background: color-mix(in srgb, var(--choice) 14%, var(--bg));
    box-shadow: inset 0 0 0 1px var(--choice);
  }
  .match strong {
    color: var(--violet);
    font-size: 1.25rem;
  }
  .match p,
  .pending p,
  .quest details p,
  .quest > p {
    margin: 0.55rem 0;
  }
  p[role="status"] {
    color: var(--accent);
    font-weight: 600;
  }
  p.failed[role="status"] {
    color: var(--negative);
  }
  summary {
    cursor: pointer;
    color: var(--blue);
    padding: 0.75rem 0 0.1rem;
    min-height: 44px;
  }
  @media (max-width: 540px) {
    .choice .primary {
      flex-basis: 100%;
    }
    .quest {
      scroll-margin-top: 10rem;
    }
  }
</style>
