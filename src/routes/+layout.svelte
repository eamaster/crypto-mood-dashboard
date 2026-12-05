<script>
  import "../ui/workspace.css";
  import { onMount } from "svelte";
  import { base } from "$app/paths";
  import { page } from "$app/stores";
  import { SUPPORTED_COINS } from "../config/constants";
  import {
    coin,
    frame,
    market,
    guest,
    notice,
    recovery,
    links,
    start,
    loadGuest,
    money,
    restoreSelection,
  } from "../ui/state";
  let menuOpen = false;
  let dark = true,
    restore = "",
    showRestore = false,
    working = false;
  function theme() {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.body.classList.toggle("dark-theme", dark);
  }
  function toggle() {
    dark = !dark;
    theme();
    localStorage.setItem("theme", dark ? "dark" : "light");
  }
  async function login(code) {
    working = true;
    try {
      await start(code);
      showRestore = false;
    } catch (e) {
      notice.set(e.message);
    } finally {
      working = false;
    }
  }
  onMount(() => {
    dark = localStorage.getItem("theme") !== "light";
    theme();
    restoreSelection();
    const a = coin.subscribe((v) => sessionStorage.setItem("coin", v)),
      b = frame.subscribe((v) => sessionStorage.setItem("frame", v));
    loadGuest()
      .then(async () => {
        if ($guest) {
          const { api } = await import("../ui/state");
          await api("/api/points/checkin", {});
          await loadGuest();
        }
      })
      .catch((e) => notice.set(e.message));
    const timer = setInterval(loadGuest, 60000);
    return () => {
      a();
      b();
      clearInterval(timer);
    };
  });
</script>

<header class="terminal-bar">
  <a class="wordmark" href={base + "/"}
    ><img src={base + "/icon-192.png"} width="24" height="24" alt="" /> Crypto Mood</a
  >
  <button class="menu-toggle" aria-expanded={menuOpen} aria-controls="workspace-nav" on:click={() => menuOpen = !menuOpen}>Menu</button>
  <nav id="workspace-nav" aria-label="Workspace" class:open={menuOpen}>
    {#each links as link}<a
        aria-current={$page.url.pathname.replace(/\/$/, "") ===
        (base + link[1]).replace(/\/$/, "")
          ? "page"
          : undefined}
        on:click={() => menuOpen = false}
        href={base + link[1]}>{link[0]}</a
      >{/each}
  </nav>
  {#if $market}<small class="feed"
      >● Updated {new Date(
        $market.price.timestampMs,
      ).toLocaleTimeString()}</small
    >{/if}
  <div class="account-controls">
  <select aria-label="Cryptocurrency" bind:value={$coin}
    >{#each Object.values(SUPPORTED_COINS) as c}<option value={c.id}
        >{c.symbol}</option
      >{/each}</select
  >
  {#if $guest}<a class="pill" href={base + "/portfolio"}
      >{money($guest.cash)} · {$guest.points} pts</a
    >{:else}<button disabled={working} on:click={() => login()}
      >Start as Guest</button
    ><button on:click={() => (showRestore = !showRestore)}>Restore</button>{/if}
  </div>
  <button class="theme-toggle" aria-label="Toggle color theme" on:click={toggle}
    >{dark ? "☀" : "☾"}</button
  >
</header>
{#if showRestore}<form
    class="message"
    on:submit|preventDefault={() => login(restore.trim())}
  >
    <label>Recovery code <input required bind:value={restore} /></label><button
      >Restore guest</button
    >
  </form>{/if}
{#if $recovery}<aside class="message">
    Save your guest recovery code <code>{$recovery}</code>
    <button
      on:click={() =>
        navigator.clipboard
          .writeText($recovery)
          .catch(() => notice.set("Select and copy the displayed code."))}
      >Copy</button
    > <button on:click={() => recovery.set("")}>Dismiss</button>
  </aside>{/if}
{#if $notice}<aside role="status" class="message">
    {$notice} <button on:click={() => notice.set("")}>Dismiss</button>
  </aside>{/if}
<main class="workspace"><slot /></main>
<footer class="terminal-foot">
  Crypto Mood Dashboard · Simulated trading · Exchange quotes in USD
</footer>
