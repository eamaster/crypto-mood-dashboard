<script>
  import { onMount } from "svelte";
  import { loadCoinNews, watchNews } from "./state";
  export let asset;
  let articles = [],
    loading = false,
    error = "";
  const stamp = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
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
    return watchNews(refresh);
  });
</script>

<div class="news-tools">
  <small role="status"
    >{loading
      ? "Updating feed…"
      : error ||
        (articles.length
          ? articles.length + " stories"
          : "No current stories.")}</small
  >
  <button disabled={loading} on:click={refresh}>Refresh headlines</button>
</div>
<!-- svelte-ignore a11y-no-noninteractive-tabindex -->
<section
  aria-label="News messages"
  class="news-feed"
  tabindex="0"
  aria-busy={loading}
>
  {#each articles as item (item.url)}
    <article>
      <header>
        <strong>{item.source}</strong><time datetime={item.publishedAt}
          >{stamp.format(new Date(item.publishedAt))}</time
        >
      </header>
      <h2>{item.title}</h2>
      {#if item.brief}<p>{item.brief}</p>
      {:else}<small>Headline only</small>{/if}
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        aria-label={"Read " + item.title + " at " + item.source}
        >Read at {item.source} ↗</a
      >
    </article>
  {/each}
</section>

<style>
  .news-tools,
  article header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.4rem 1rem;
  }
  .news-tools {
    padding: 0.4rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .news-tools button {
    min-height: 44px;
  }
  .news-feed {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: clamp(0.65rem, 2vw, 1.5rem);
    background: var(--bg);
  }
  article {
    max-width: 64ch;
    border: 1px solid var(--line);
    border-inline-start: 3px solid var(--blue);
    border-radius: 0.25rem 1rem 1rem;
    padding: 0.85rem 1rem;
    background: var(--panel);
    overflow-wrap: anywhere;
  }
  article + article {
    margin-top: 0.8rem;
  }
  article header {
    font-size: 0.8rem;
    color: var(--blue);
  }
  time {
    color: var(--quiet);
  }
  article h2 {
    font-size: 1.1rem;
    line-height: 1.35;
    margin: 0.55rem 0;
  }
  p {
    margin: 0.4rem 0;
    line-height: 1.55;
  }
  small {
    display: block;
  }
  a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 0.88rem;
    font-weight: 600;
  }
</style>
