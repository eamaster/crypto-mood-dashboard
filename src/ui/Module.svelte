<script>
  import { marketPath } from "../config/deployment";
  import { onMount } from "svelte";
  import { base } from "$app/paths";
  import { coin, api, money, pct } from "./state";
  import Chart from "./Chart.svelte";
  export let mode;
  const titles = {
    "price-fetcher": "Price fetcher",
    "coin-news": "Coin news",
    "price-chart": "Price chart",
    "mood-impact-chart": "Mood impact chart",
    "sentiment-analyzer": "Sentiment analyzer",
  };
  let data = null,
    error = "",
    loading = false,
    ready = false,
    live = false,
    timer,
    generation = 0;
  let headlines = "",
    lastAsset;
  async function load(asset) {
    const id = ++generation;
    error = "";
    loading = true;
    if (lastAsset !== asset) data = null;
    lastAsset = asset;
    try {
      let result;
      if (mode === "sentiment-analyzer") {
        const entries = headlines
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
        if (!entries.length) throw new Error("Enter at least one headline.");
        result = await api("/sentiment", { headlines: entries });
      } else if (mode === "price-fetcher")
        result = await api("/price?coin=" + asset);
      else if (mode === "coin-news") result = await api("/news?coin=" + asset);
      else result = await api(marketPath(asset, "7D"));
      if (id === generation) data = result;
    } catch (e) {
      if (id === generation) {
        error = e.message;
        if (e.status === 404) {
          live = false;
          clearInterval(timer);
        }
      }
    } finally {
      if (id === generation) loading = false;
    }
  }
  function toggleLive() {
    live = !live;
    clearInterval(timer);
    if (live) {
      load($coin);
      timer = setInterval(() => load($coin), 60000);
    }
  }
  $: if (ready && mode !== "sentiment-analyzer") load($coin);
  onMount(() => {
    ready = true;
    return () => {
      generation++;
      clearInterval(timer);
    };
  });
</script>

<a href={base + "/modules"}>← All modules</a>
<h1>{titles[mode]}</h1>
<section class="surface">
  {#if mode === "sentiment-analyzer"}<form
      on:submit|preventDefault={() => load($coin)}
    >
      <label
        >Headlines, one per line<textarea
          rows="6"
          required
          bind:value={headlines}
        ></textarea></label
      ><button class="primary" disabled={loading}>Analyze headlines</button>
    </form>
  {:else}<div class="actions">
      <strong>{$coin}</strong><button
        disabled={loading}
        on:click={() => load($coin)}>Refresh</button
      >{#if mode.includes("chart")}<button
          aria-pressed={live}
          on:click={toggleLive}
          >{live ? "Pause updates" : "Update every minute"}</button
        >{/if}
    </div>{/if}
  {#if loading}<p role="status">Refreshing…</p>{/if}{#if error}<p role="status">
      {error}
    </p>{/if}{#if data}
    {#if mode === "price-fetcher"}<h2>{money(data.price)}</h2>
      <p>{pct(data.change24h)} over 24 hours · {data.source}</p>
    {:else if mode === "coin-news"}{#each data.headlines as a}<div class="line">
          <a href={a.url} rel="noreferrer">{a.title}</a><small>{a.source}</small
          >
        </div>{:else}<p>Headlines unavailable.</p>{/each}
    {:else if mode === "sentiment-analyzer"}<h2>{data.category}</h2>
      <p>Headline score {data.score} out of 5 · Keyword analysis</p>
      {#each Object.entries(data.breakdown) as [label, count]}<div class="line">
          <span>{label}</span><b>{count}</b>
        </div>{/each}
    {:else}<Chart {data} sentiment={mode === "mood-impact-chart"} />{/if}{/if}
</section>
