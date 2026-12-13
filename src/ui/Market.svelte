<script>
  import Timeframes from "./Timeframes.svelte";
  import { onMount, tick } from "svelte";
  import { marketHref, workspaceHref } from "../lib/config";

  import {
    coin,
    frame,
    market,
    issue,
    busy,
    refresh,
    stopMarket,
    pct,
  } from "./state";
  import { frames, settings, SUPPORTED_COINS } from "../config/constants";
  import { priceLabel, timeLabel } from "./market-display";
  import Chart from "./Chart.svelte";
  import TradePlan from "./TradePlan.svelte";
  import PredictionQuest from "./PredictionQuest.svelte";
  import HeadlineList from "./HeadlineList.svelte";
  export let technical = false;
  let mounted = false,
    timer,
    expired = true,
    scrollToQuest = false;
  $: if (mounted && $coin && $frame) refresh();
  $: if (mounted) schedule($market, $busy, $issue);
  $: if (scrollToQuest && $market) {
    scrollToQuest = false;
    tick().then(() => document.getElementById("quest")?.scrollIntoView());
  }
  function schedule(snapshot, loading, error) {
    clearTimeout(timer);
    const remaining = snapshot?.expiresAt - Date.now();
    expired = !!error || !(remaining > 0);
    if (loading || document.hidden) return;
    // Retry failures at the normal cadence. A late response must not start a retry loop.
    const delay = expired ? settings.marketTTL * 1000 : remaining;
    timer = setTimeout(() => {
      expired = true;
      refresh({ automatic: true });
    }, delay);
  }
  function visibility() {
    schedule($market, $busy, $issue);
    if (!document.hidden && expired) refresh({ automatic: true });
  }
  onMount(() => {
    mounted = true;
    scrollToQuest = location.hash === "#quest";
    document.addEventListener("visibilitychange", visibility);
    return () => {
      mounted = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      stopMarket();
    };
  });
</script>

<div class="page-heading">
  <div>
    <small>MARKET WORKSPACE</small>
    <h1>
      {technical
        ? "Technical analysis"
        : SUPPORTED_COINS[$coin].name + " overview"}
    </h1>
  </div>
  <Timeframes />
</div>
{#if $issue}<section class="surface" role="status">
    {$issue}
    {#if $market}Showing the last successful snapshot.{/if}
    <button on:click={() => refresh()}>Retry</button>
  </section>
{/if}
{#if !$market && !$issue}<div class="surface skeleton" role="status">
    Loading market observations…
  </div>
{:else if $market}
  {@const s = $market}
  <div class="kpis">
    <article>
      <small>Exchange price</small><strong>{priceLabel(s.price.price)}</strong
      ><span
        class:loss={s.price.change24h < 0}
        class:gain={s.price.change24h > 0}>{pct(s.price.change24h)} · 24h</span
      ><small
        >Updated {new Date(s.price.timestampMs).toLocaleTimeString()}</small
      >
    </article>
    <article data-tone={s.signal.label.toLowerCase()}>
      <small>Consensus</small><strong>{s.signal.label}</strong>
      <a href="#signal" class="jump">Trading signal ↓</a>
    </article>
    <article>
      <small>Wilder RSI (14)</small><strong>{s.ta.rsi?.toFixed(1)}</strong
      ><meter min="0" max="100" value={s.ta.rsi} aria-label="RSI"></meter>
    </article>
    <article>
      <small>Latest pattern</small><strong
        >{s.ta.latestPattern?.names.join(" · ") ||
          "No match in this view"}</strong
      ><span
        >{#if s.ta.latestPattern}Opened {timeLabel(s.ta.latestPattern.time)} ·
        {/if}{frames[s.frame].minutes} minute candles</span
      >
    </article>
  </div>
  <div class="market-grid">
    <section class="surface">
      <div class="section-title">
        <h2>Price &amp; sentiment</h2>
        <span>{$busy ? "Refreshing" : s.source} · UTC</span>
      </div>
      <Chart data={s} {technical} />
      <div class="actions">
        {#if !expired && s.plan?.action === "WAIT" && s.plan.reason !== "stale"}
          <a href={marketHref("/portfolio", s)}>Paper exchange</a>
        {/if}
        <a href={workspaceHref("/chat") + "?asset=" + s.coin}
          >Discuss {SUPPORTED_COINS[s.coin].symbol}</a
        ><a href="#quest">Predict &amp; earn points ↓</a>
      </div>
    </section>
    <TradePlan snapshot={s} {expired} />
  </div>
  <div class="market-grid">
    <section class="surface">
      <div class="section-title">
        <h2>Technical snapshot</h2>
        <small>Last close · {priceLabel(s.candles.at(-1).close)}</small>
      </div>
      {#each [["SMA (20)", s.ta.sma20], ["SMA (50)", s.ta.sma50], ["Lower band", s.ta.bands?.lower], ["Upper band", s.ta.bands?.upper], ["Recent support", s.levels.support], ["Recent resistance", s.levels.resistance]] as row}<div
          class="line"
        >
          <span>{row[0]}</span><b>{priceLabel(row[1])}</b>
        </div>{/each}
    </section>
    <section class="surface">
      <h2>Signal breakdown</h2>
      {#each Object.entries(s.signal.votes) as [key, v]}<div class="line">
          <span>{key === "ai" ? "AI" : key}</span><b
            class="vote"
            data-tone={v === null
              ? "missing"
              : v > 0
                ? "bullish"
                : v < 0
                  ? "bearish"
                  : "neutral"}
            >{v === null
              ? "Unavailable"
              : v > 0
                ? "Bullish"
                : v < 0
                  ? "Bearish"
                  : "Neutral"}</b
          >
        </div>{/each}
      <p class="muted">
        Only the last closed candle votes on the pattern. Missing inputs are
        excluded.
      </p>
    </section>
  </div>
  {#key s.coin + s.frame}
    <PredictionQuest snapshot={s} {expired} />
  {/key}
  <section class="surface">
    {#key s.coin}<HeadlineList articles={s.articles} asset={s.coin} />{/key}
  </section>
{/if}

<style>
  .jump {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    line-height: 1.3;
    font-weight: 600;
  }
</style>
