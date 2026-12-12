<script>
  import { base } from "$app/paths";
  import { loadCoinNews, coin } from "../../ui/state";
  import { modules } from "../../config/modules";
  import { SUPPORTED_COINS } from "../../config/constants";
  import {
    analyzeSentimentWithKeywords,
    headlineLimit,
  } from "../../core/headlines";
  const title = modules["sentiment-analyzer"].title;
  let draft = "",
    result = null,
    busy = false,
    issue = "",
    request = 0,
    loadedAsset = null;
  $: entries = draft
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  function invalidate() {
    request++;
    busy = false;
    result = null;
    issue = "";
  }
  $: selected($coin);
  function selected(asset) {
    if (loadedAsset && loadedAsset !== asset) {
      draft = "";
      loadedAsset = null;
    }
    invalidate();
  }
  async function load() {
    if (busy) return;
    const id = ++request;
    busy = true;
    issue = "";
    try {
      const data = await loadCoinNews($coin);
      if (id !== request) return;
      const titles = data.headlines.map((h) => h.title?.trim()).filter(Boolean);
      if (!titles.length)
        throw new Error(
          "No current headlines available. You can paste your own below.",
        );
      loadedAsset = $coin;
      draft = titles.slice(0, headlineLimit).join("\n");
      result = null;
    } catch (e) {
      if (id === request) issue = e.message;
    } finally {
      if (id === request) busy = false;
    }
  }
  function analyze() {
    if (!entries.length || entries.length > headlineLimit) return;
    result = analyzeSentimentWithKeywords(entries);
    issue = "";
  }
</script>

<svelte:head><title>{title} · Crypto Mood</title></svelte:head>
<a href={base + "/modules"}>← All modules</a>
<h1>{title}</h1>
<section class="surface analyzer">
  <form on:submit|preventDefault={analyze}>
    <div class="editor-heading">
      <label for="headline-input">Headlines</label>
      <button type="button" disabled={busy} on:click={load}
        >{busy
          ? "Loading…"
          : "Load " + SUPPORTED_COINS[$coin].symbol + " headlines"}</button
      >
    </div>
    <textarea
      id="headline-input"
      rows="4"
      bind:value={draft}
      on:input={() => {
        loadedAsset = null;
        invalidate();
      }}
      aria-describedby="headline-count"
      placeholder="Paste one headline per line, or load the latest coin news."
    ></textarea>
    <div class="editor-heading">
      <small id="headline-count"
        >{entries.length} / {headlineLimit} headlines</small
      >
      <button
        class="primary"
        disabled={busy || !entries.length || entries.length > headlineLimit}
        >Analyze headlines</button
      >
    </div>
  </form>
  {#if entries.length > headlineLimit}<p role="status">
      Remove {entries.length - headlineLimit} headlines to continue.
    </p>{/if}
  {#if issue}<p role="status">{issue}</p>{/if}
  {#if result}<div class="results" role="status">
      <h2>{result.category}</h2>
      <p>Keyword score {result.score} on a −5 to +5 scale</p>
      {#each Object.entries(result.breakdown) as [label, count]}<div
          class="line"
        >
          <span>{label}</span><strong>{count}</strong>
        </div>{/each}
    </div>{/if}
</section>

<style>
  .analyzer {
    max-width: 60rem;
  }
  .editor-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
  label {
    font-weight: 700;
  }
  textarea {
    min-height: 7rem;
    max-width: 100%;
    resize: vertical;
    background: var(--bg);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 0.65rem;
  }
  textarea::placeholder {
    color: var(--quiet);
  }
  .results {
    border-top: 1px solid var(--line);
    margin-top: 1.25rem;
    padding-top: 1rem;
  }
  .results h2 {
    text-transform: capitalize;
  }
</style>
