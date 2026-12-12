<script>
  import { base } from "$app/paths";
  import { guest, money } from "../../ui/state";
  import { SUPPORTED_COINS, settings } from "../../config/constants";
  import { WORKER_URL } from "../../lib/config";
  import TradeLedger from "../../ui/TradeLedger.svelte";
</script>

<svelte:head><title>Paper wallet · Crypto Mood</title></svelte:head>
<h1>Paper wallet</h1>
{#if base}<a href={WORKER_URL + "/wallet"}>Open your secure paper wallet</a>
{:else if $guest}
  <section class="surface wallet">
    <div>
      <small>Available virtual USDT</small>
      <h2>{money($guest.cash)}</h2>
      <p>
        Paper buying power · Initial funding {money(settings.startingCash)} USDT
      </p>
    </div>
    <a class="pill" href={base + "/portfolio"}>Place a paper order ↗</a>
  </section>
  <section class="surface">
    <h2>Assets</h2>
    <p>Total wallet value · <strong>{money($guest.equity)}</strong></p>
    {#each $guest.holdings as h}<div class="line">
        <span>{SUPPORTED_COINS[h.coin].symbol} · {h.quantity}</span><strong
          >{money(h.value)}</strong
        >
      </div>
    {:else}<p>Your wallet currently holds virtual cash only.</p>{/each}
  </section>
  <section class="surface">
    <h2>Cash activity</h2>
    <TradeLedger entries={$guest.history} wallet />
  </section>
{:else}<section class="surface">
    <p>
      Start as Guest or sign in to view your virtual cash and trade activity.
    </p>
    <a href={base + "/account"}>Sign in</a>
  </section>{/if}

<style>
  .wallet {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    background: linear-gradient(
      115deg,
      color-mix(in srgb, var(--accent) 15%, var(--panel)),
      var(--panel)
    );
  }
  .wallet h2 {
    font-size: clamp(2rem, 5vw, 3.6rem);
    margin: 0.3rem 0;
  }
</style>
