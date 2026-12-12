<script>
  import { money } from "./state";
  import { SUPPORTED_COINS } from "../config/constants";
  export let entries,
    wallet = false;
</script>

<div class="ledger">
  <table>
    <thead
      ><tr
        ><th>Trade</th><th>Quantity</th><th>Fill price</th><th>Paper fee</th><th>Cash movement</th
        >{#if wallet}<th>Cash after fill</th>{/if}</tr
      ></thead
    >
    <tbody
      >{#each entries as t (t.id)}<tr>
          <td
            ><strong>{SUPPORTED_COINS[t.coin].symbol} · {t.side}{t.automated ? " · Bot" : ""}</strong><small
              >{new Date(t.created).toLocaleString()}</small
            ></td
          >
          <td>{t.quantity}</td><td>{money(t.price)}</td><td>{money((t.fee??0)/100)}</td>
          <td class:credit={t.side === "sell"}
            >{t.side === "sell" ? "+" : "−"}{money(t.amount / 100)}</td
          >
          {#if wallet}<td>{money(t.balanceAfter / 100)}</td>{/if}
        </tr>{:else}<tr
          ><td colspan={wallet ? 6 : 5}
            >Your first paper order will appear here.</td
          ></tr
        >{/each}</tbody
    >
  </table>
</div>

<style>
  .ledger {
    overflow-x: auto;
  }
  small {
    display: block;
  }
  .credit {
    color: var(--accent);
  }
  td,
  th {
    white-space: nowrap;
  }
</style>
