<script>
  import { guest, money, pct } from "../../ui/state";
  import GuestActions from "../../ui/GuestActions.svelte";
  import Chart from "../../ui/Chart.svelte";
  import { settings } from "../../config/constants";
</script>

<small>PAPER TRADING</small>
<h1>Portfolio</h1>
<section class="surface">
  <h2>Market order</h2>
  <p>
    Starting balance {money(settings.startingCash)} USDT. USD quotes are valued at
    1 USDT per dollar.
  </p>
  <GuestActions mode="trade" />
</section>
{#if $guest}<div class="kpis">
    {#each [["Total equity", $guest.equity], ["Available cash", $guest.cash], ["Unrealized P&L", $guest.unrealized], ["Realized P&L", $guest.realized]] as [label, v]}<article
      >
        <small>{label}</small><strong>{money(v)}</strong
        >{#if label.includes("P&L")}<span
            >{pct(
              label === "Realized P&L"
                ? $guest.realizedPct
                : $guest.unrealizedPct,
            )}</span
          >{/if}
      </article>{/each}
  </div>
  <div class="market-grid">
    <section class="surface">
      <h2>Asset allocation</h2>
      {#if $guest.equity !== null}<Chart
          allocation
          data={[
            { label: "Cash", amount: $guest.cash },
            ...$guest.holdings.map((p) => ({ label: p.coin, amount: p.value })),
          ]}
        />{:else}<p>Waiting for current quotes.</p>{/if}
      {#each $guest.holdings as p}<div class="line">
          <span>{p.coin} · {p.quantity}</span><b>{money(p.value)}</b>
        </div>{/each}
    </section>
    <section class="surface">
      <h2>{$guest.rank}</h2>
      <p>{$guest.points} points · {$guest.streak} day streak</p>
      <p>
        Prediction accuracy {$guest.accuracy === null
          ? "Awaiting results"
          : pct($guest.accuracy)}
      </p>
      <h3>Guest leaderboard</h3>
      {#each $guest.leaderboard as entry}<div class="line">
          <span>Guest {entry.alias}</span><b>{entry.points} pts</b>
        </div>{/each}
    </section>
  </div>
  <section class="surface">
    <h2>Trade history</h2>
    <table>
      <thead
        ><tr
          ><th>Asset / side</th><th>Quantity</th><th>Fill price</th><th
            >Value</th
          ></tr
        ></thead
      ><tbody
        >{#each $guest.history as t}<tr
            ><td>{t.coin} · {t.side}</td><td>{t.quantity}</td><td
              >{money(t.price)}</td
            ><td>{money(t.amount / 100)}</td></tr
          >{:else}<tr
            ><td colspan="4">Your first paper order will appear here.</td></tr
          >{/each}</tbody
      >
    </table>
  </section>
  <section class="surface">
    <h2>Predictions</h2>
    {#each $guest.predictions as p}<div class="line">
        <span>{p.coin} · {p.direction} · {p.horizon}h</span><b
          >{p.result || "Pending"}</b
        >
      </div>{:else}<p>No predictions yet.</p>{/each}
  </section>{/if}
