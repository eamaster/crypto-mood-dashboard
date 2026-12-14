<script>
  import { timeLabel } from "./market-display";
  import { scoreHeadline } from "../core/headlines";
  import { settings, SUPPORTED_COINS } from "../config/constants";
  export let articles;
  export let asset;
  const filters = ["all", "positive", "neutral", "negative"];
  const pageSize = 5;
  let toolbar;
  let filter = "all",
    limit = pageSize;
  $: items = articles.map((article) => ({
    ...article,
    tone: article.tone ?? scoreHeadline(article).sentiment,
  }));
  $: matches =
    filter === "all" ? items : items.filter((item) => item.tone === filter);
  function select(tone) {
    filter = tone;
    limit = pageSize;
  }
</script>

<div class="news">
  <div class="section-title">
    <h2>Recent headlines</h2>
    <small>{SUPPORTED_COINS[asset].symbol} · Past {settings.newsWindowHours}h · Newest first</small>
  </div>
  {#if items.length}
    <div class="toolbar">
      <div
        bind:this={toolbar}
        class="filters"
        role="group"
        aria-label="Filter by headline tone"
      >
        {#each filters as tone}
          {@const count =
            tone === "all"
              ? items.length
              : items.filter((item) => item.tone === tone).length}
          <button aria-pressed={filter === tone} on:click={() => select(tone)}
            >{tone} <span>{count}</span></button
          >
        {/each}
      </div>
      <small>Tone is based on headline keywords.</small>
    </div>
    <ol>
      {#each matches.slice(0, limit) as item (item.url)}
        <li>
          <div class="metadata">
            <b data-tone={item.tone}>{item.tone}</b><span>{item.source}</span>
            <time datetime={item.publishedAt}
              >{timeLabel(item.publishedAt)}</time
            >
          </div>
          <a href={item.url} target="_blank" rel="noopener noreferrer"
            >{item.title} <span aria-hidden="true">↗</span></a
          >
          {#if item.brief}
            <details>
              <summary>Read brief</summary>
              <p>{item.brief}</p>
            </details>
          {/if}
        </li>
      {:else}
        <li>
          No {filter} headlines in this feed.
          <button on:click={() => select("all")}>Show all</button>
        </li>
      {/each}
    </ol>
    <div class="more">
      <small role="status"
        >Showing {Math.min(limit, matches.length)} of {matches.length}</small
      >
      {#if matches.length > limit}
        <button on:click={() => (limit += pageSize)}
          >Show {Math.min(pageSize, matches.length - limit)} more</button
        >
      {/if}
      {#if limit > pageSize}
        <button
          on:click={() => {
            limit = pageSize;
            toolbar.querySelector("button[aria-pressed=true]").focus();
          }}>Show fewer</button
        >
      {/if}
    </div>
  {:else}
    <p>No recent headlines available for {SUPPORTED_COINS[asset].name}.</p>
  {/if}
</div>

<style>
  .news {
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 0;
  }
  .toolbar,
  .filters,
  .metadata,
  .more {
    display: flex;
    gap: 0.55rem;
    align-items: center;
    flex-wrap: wrap;
  }
  .toolbar {
    margin: 1rem 0;
    justify-content: space-between;
  }
  .filters button {
    text-transform: capitalize;
    border-radius: 2rem;
    font-size: 0.9rem;
  }
  .news button {
    min-height: 44px;
  }
  .filters button[aria-pressed="true"] {
    color: var(--accent);
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, var(--panel));
  }
  .filters span {
    margin-left: 0.2rem;
    font-variant-numeric: tabular-nums;
  }
  ol {
    padding: 0;
    list-style: none;
    margin: 0;
  }
  li {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.2rem 1rem;
    align-items: center;
    padding: 0.95rem 0;
    border-top: 1px solid var(--line);
  }
  .metadata {
    grid-column: 1/-1;
    font-size: 0.84rem;
    color: var(--quiet);
  }
  .metadata b {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    text-transform: capitalize;
    color: var(--blue);
    font-weight: 600;
  }
  b:before {
    content: "";
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: currentColor;
  }
  b[data-tone="positive"] {
    color: var(--accent);
  }
  b[data-tone="negative"] {
    color: var(--negative);
  }
  .news li a {
    color: var(--ink);
    font-size: 1.05rem;
    font-weight: 620;
    line-height: 1.45;
    text-decoration: none;
    align-content: center;
    min-height: 44px;
  }
  .news li a:hover {
    text-decoration: underline;
  }
  a span,
  summary {
    color: var(--accent);
  }
  summary {
    cursor: pointer;
    min-height: 44px;
    align-content: center;
    font-size: 0.91rem;
  }
  details[open] {
    grid-column: 1/-1;
  }
  p {
    max-width: 75ch;
    margin: 0.25rem 0;
    color: var(--quiet);
  }
  .more {
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }
  .more small {
    margin-right: auto;
  }
  @media (max-width: 640px) {
    .filters {
      display: grid;
      grid-template-columns: 1fr 1fr;
      width: 100%;
    }
    .filters button {
      padding: 0.45rem;
    }
    .news li {
      grid-template-columns: 1fr;
    }
    .metadata {
      gap: 0.3rem 0.7rem;
    }
    .more small {
      width: 100%;
    }
  }
</style>
