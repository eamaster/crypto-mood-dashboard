<script>
  import { accountHref, workspaceHref } from "../lib/config";
  import "../ui/workspace.css";
  import { browser } from "$app/environment";
  import { afterNavigate } from "$app/navigation";
  import { onMount } from "svelte";
  import { base } from "$app/paths";
  import { page } from "$app/stores";
  import { navigation as links } from "../config/modules";
  import { SUPPORTED_COINS } from "../config/constants";
  import {
    coin,
    frame,
    market,
    guest,
    notice,
    recovery,
    start,
    loadGuest,
    accountIssue,
    money,
    restoreSelection,
  } from "../ui/state";
  if (browser) restoreSelection($page.url.searchParams);
  afterNavigate(({ to, from }) => {
    if (from?.url && to?.url?.searchParams.has("coin") &&
        (from.url.pathname !== to.url.pathname || from.url.search !== to.url.search))
      restoreSelection(to.url.searchParams);
  });
  let menuOpen = false;
  let dark = true,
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
  async function login() {
    working = true;
    try {
      await start();
    } catch (e) {
      notice.set(e.message);
    } finally {
      working = false;
    }
  }
  onMount(() => {
    dark = localStorage.getItem("theme") !== "light";
    theme();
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
    const onPush = (event) => {
      if (event.data?.type === "refresh-alerts") loadGuest();
    };
    navigator.serviceWorker?.addEventListener("message", onPush);
    const timer = setInterval(loadGuest, 60000);
    return () => {
      a();
      b();
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", onPush);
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
        href={workspaceHref(link[1])}>{link[0]}</a
      >{/each}
  </nav>
  {#if $market?.coin === $coin && $market.frame === $frame}<small class="feed"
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
  {#if $guest}<a class="pill" href={workspaceHref("/wallet")}
      >{money($guest.cash)}</a
    ><a class="pill" href={accountHref}>Account · {$guest.points} pts</a>{:else}<button disabled={working} on:click={() => login()}
      >Start as Guest</button
    ><a class="pill" href={accountHref}>Sign in</a>{/if}
  </div>
  <button class="theme-toggle" aria-label="Toggle color theme" on:click={toggle}
    >{dark ? "☀" : "☾"}</button
  >
</header>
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
{#if $accountIssue}<aside class="message" role="status">{$accountIssue} <button on:click={loadGuest}>Retry</button></aside>{/if}
{#if $notice}<aside role="status" class="message">
    {$notice} <button on:click={() => notice.set("")}>Dismiss</button>
  </aside>{/if}
<main class="workspace"><slot /></main>
<footer class="terminal-foot">
  <span><strong>Crypto Mood Dashboard</strong> · Paper trading in virtual USDT</span>
  <div>Market data · <a href="https://www.kraken.com/prices">Kraken</a> · <a href="https://exchange.coinbase.com/">Coinbase Exchange</a></div>
  <div>Headline feeds · <a href="https://newsapi.org/">NewsAPI</a> · <a href="https://news.google.com/">Google News</a> · <a href="https://www.coindesk.com/">CoinDesk</a></div>
</footer>

<style>.terminal-foot a {color:var(--accent)} .terminal-foot div {margin-top:.35rem}</style>
