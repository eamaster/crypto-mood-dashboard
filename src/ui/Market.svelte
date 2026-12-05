<script>
  import { onMount } from "svelte";
  import { base } from "$app/paths";
  import {
    coin,
    frame,
    market,
    issue,
    busy,
    refresh,
    money,
    pct,
  } from "./state";
  import { frames, SUPPORTED_COINS } from "../config/constants";
  import Chart from "./Chart.svelte";
  import GuestActions from "./GuestActions.svelte";
  export let technical = false;
  let mounted = false;
  $: if (mounted && $coin && $frame) refresh();
  onMount(() => {
    mounted = true;
    const timer = setInterval(() => refresh({ automatic: true }), 60000);
    return () => clearInterval(timer);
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
  <div class="segments" aria-label="Chart timeframe">
    {#each Object.keys(frames) as f}<button
        aria-pressed={$frame === f}
        on:click={() => frame.set(f)}>{f}</button
      >{/each}
  </div>
</div>
{#if $issue}<section class="surface" role="status">
    {$issue} <button on:click={() => refresh()}>Retry</button>
  </section>
{:else if !$market}<div class="surface skeleton" role="status">
    Loading market observations…
  </div>
{:else}
  {@const s = $market}
  <div class="kpis">
    <article>
      <small>Exchange price</small><strong>{money(s.price.price)}</strong><span
        >{pct(s.price.change24h)} · 24h</span
      ><small
        >Updated {new Date(s.price.timestampMs).toLocaleTimeString()}</small
      >
    </article>
    <article>
      <small>Consensus</small><strong>{s.signal.label}</strong><span
        >Weighted evidence</span
      >
    </article>
    <article>
      <small>Wilder RSI (14)</small><strong>{s.ta.rsi?.toFixed(1)}</strong
      ><meter min="0" max="100" value={s.ta.rsi} aria-label="RSI"></meter>
    </article>
    <article>
      <small>Latest pattern</small><strong
        >{s.ta.patterns.join(" · ") || "None detected"}</strong
      ><span>{frames[s.frame].minutes} minute candles</span>
    </article>
  </div>
  <div class="market-grid">
    <section class="surface">
      <div class="section-title">
        <h2>Price &amp; sentiment</h2>
        <span>{$busy ? "Refreshing" : s.source} · UTC</span>
      </div>
      <Chart data={s} />
      <div class="actions">
        <a class="primary" href={base + "/portfolio"}>Paper trade ↗</a><a
          href="#quest">Predict &amp; earn points ↓</a
        >
      </div>
    </section>
    <section class="surface">
      <h2>Signal breakdown</h2>
      {#each Object.entries(s.signal.votes) as [key, v]}<div class="line">
          <span>{key}</span><b
            >{v === null
              ? "Unavailable"
              : v > 0
                ? "Bullish"
                : v < 0
                  ? "Bearish"
                  : "Neutral"}</b
          >
        </div>{/each}
      <p class="muted">Opposing inputs offset each other in the consensus.</p>
    </section>
  </div>
  <div class="market-grid">
    <section class="surface">
      <h2>Technical snapshot</h2>
      {#each [["SMA (20)", s.ta.sma20], ["SMA (50)", s.ta.sma50], ["Lower band", s.ta.bands?.lower], ["Upper band", s.ta.bands?.upper]] as row}<div
          class="line"
        >
          <span>{row[0]}</span><b>{money(row[1])}</b>
        </div>{/each}
    </section>
    <section class="surface">
      <h2>Workers AI outlook</h2>
      {#if s.ai}<p>{s.ai.patternOutlook}</p>
        <ul>
          {#each s.ai.rationale as reason}<li>{reason}</li>{/each}
        </ul>
        <small>{s.ai.riskWarning}</small>{:else}<p>
          AI outlook unavailable. The consensus uses the available observations.
        </p>{/if}
    </section>
  </div>
  <section id="quest" class="surface">
    <h2>Pattern quest</h2>
    <GuestActions mode="quest" snapshot={s} />
  </section>
  <section class="surface">
    <h2>Recent headlines</h2>
    {#each s.articles as article}<p>
        <a href={article.url} rel="noreferrer">{article.title}</a>
      </p>{:else}<p>Headlines unavailable.</p>{/each}
  </section>
{/if}
