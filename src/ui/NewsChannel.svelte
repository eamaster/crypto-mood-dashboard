<script>
  import { onMount } from "svelte";
  import { loadCoinNews } from "./state";
  export let asset;
  let articles = [],
    loading = false,
    error = "";
  async function refresh() {
    if (loading) return;
    loading = true;
    error = "";
    try {
      articles = (await loadCoinNews(asset)).headlines;
    } catch (e) {
      error = e.message;
    } finally {
      loading = false;
    }
  }
  onMount(() => {
    refresh();
  });
</script>

<section aria-label="News feed">
  <button disabled={loading} on:click={refresh}
    >{loading ? "Refreshing…" : "Refresh headlines"}</button
  >
  {#if error}<p role="status">{error}</p>{/if}
  {#each articles as item}<article>
      <small>{item.source}</small><a
        href={item.url}
        rel="noreferrer"
        target="_blank">{item.title}</a
      >
    </article>
  {:else}{#if !loading && !error}<p>No current headlines.</p>{/if}{/each}
</section>

<style>
  section {
    overflow: auto;
    padding: 1rem;
  }
  article {
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--line);
  }
  a {
    display: block;
  }
</style>
