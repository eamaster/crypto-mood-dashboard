<script>
  import { resultLabel } from "../../core/quest";
  import TradeLedger from "../../ui/TradeLedger.svelte";
  import { base } from "$app/paths";
  import { guest, money, pct } from "../../ui/state";
  import PaperExchange from "../../ui/PaperExchange.svelte";
  import Chart from "../../ui/Chart.svelte";
</script>

<small>PAPER TRADING</small>
<h1>Portfolio</h1>
<section class="surface">
  <h2>Paper exchange</h2>
  <p>
    Exchange virtual USDT and crypto at the current market price. USD quotes use a 1:1 USDT rate.
  </p>
  <PaperExchange />
</section>
{#if $guest}<div class="kpis">
    {#each [["Total equity", $guest.equity], ["Available cash", $guest.cash], ["Unrealized P&L", $guest.unrealized], ["Realized P&L", $guest.realized]] as [label, v]}<article
      >
        <small>{label}</small><strong>{money(v)}</strong
        >{#if label.includes("P&L")}<span
            >{label === "Unrealized P&L" && !$guest.holdings.length ? "No open positions" : pct(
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
      <p>{$guest.points} lifetime points · {$guest.streak} day streak</p>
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
    <a href={base+"/wallet"}>Open paper wallet ↗</a>
    <TradeLedger entries={$guest.history} />
  </section>
  <section class="surface">
    <h2 id="predictions">Predictions</h2>
    {#each $guest.predictions as p}<div class="line">
        <span>{p.coin} · {p.direction} · {p.horizon}h</span><b
          >{resultLabel(p)}</b
        >
      </div>{:else}<p>No predictions yet.</p>{/each}
  </section>{/if}
