<script>
  import { marketPath } from "../config/deployment";
  import { onMount } from "svelte";
  import { base } from "$app/paths";
  import { coin, api, loadCoinNews, watchNews, money, pct } from "./state";
  import HeadlineList from "./HeadlineList.svelte";
  import Chart from "./Chart.svelte";
  import { modules } from "../config/modules";
  export let mode;
  let data = null,
    error = "",
    loading = false,
    ready = false,
    live = false,
    timer,
    generation = 0;
  let lastAsset;
  async function load(asset) {
    const id = ++generation;
    error = "";
    loading = true;
    if (lastAsset !== asset) data = null;
    lastAsset = asset;
    try {
      let result;
      if (mode === "price-fetcher") result = await api("/price?coin=" + asset);
      else if (mode === "coin-news") result = await loadCoinNews(asset);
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
      timer = setInterval(() => {
        if (!document.hidden && !loading) load($coin);
      }, 60000);
    }
  }
  $: if (ready) load($coin);
  onMount(() => {
    ready = true;
    const stopNews = mode === "coin-news" && watchNews(() => {
      if (!loading) load($coin);
    });
    return () => {
      if (stopNews) stopNews();
      generation++;
      clearInterval(timer);
    };
  });
</script>

<a href={base + "/modules"}>← All modules</a>
<h1>{modules[mode].title}</h1>
<section class="surface">
  <div class="actions">
    <strong>{$coin}</strong><button
      disabled={loading}
      on:click={() => load($coin)}>Refresh</button
    >{#if mode.includes("chart")}<button
        aria-pressed={live}
        on:click={toggleLive}
        >{live ? "Pause updates" : "Update every minute"}</button
      >{/if}
  </div>
  {#if loading}<p role="status">Refreshing…</p>{/if}{#if error}<p role="status">
      {error}
    </p>{/if}{#if data}
    {#if mode === "price-fetcher"}<h2>{money(data.price)}</h2>
      <p>{pct(data.change24h)} over 24 hours · {data.source}</p>
    {:else if mode === "coin-news"}<HeadlineList asset={$coin} articles={data.headlines}/>
    {:else}<Chart {data} sentiment={mode === "mood-impact-chart"} />{/if}{/if}
</section>
