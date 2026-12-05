<script>
  import { guest, frame, coin, notice, loadGuest, api, start } from "./state";
  import { settings } from "../config/constants";
  export let mode,
    snapshot = null;
  let side = "buy",
    quantity,
    metric = "price",
    op = "<",
    target,
    direction = "UP",
    hours = 1,
    working = false,
    orderKey = "";
  async function send(path, fields) {
    working = true;
    try {
      if (!$guest) await start();
      if (!$guest) return;
      await api("/api/" + path, { coin: $coin, frame: $frame, ...fields });
      orderKey = "";
      await loadGuest();
      notice.set("Saved.");
    } catch (e) {
      notice.set(e.message);
    } finally {
      working = false;
    }
  }
  function trade() {
    orderKey ||= crypto.randomUUID();
    return send("portfolio/trade", { side, quantity, key: orderKey });
  }
  $: resetKey(side, quantity, $coin);
  function resetKey() {
    orderKey = "";
  }
</script>

{#if mode === "trade"}<form class="actions" on:submit|preventDefault={trade}>
    <label
      >Side<select bind:value={side}
        ><option value="buy">Buy</option><option value="sell">Sell</option
        ></select
      ></label
    >
    <label
      >Quantity · {$coin}<input
        type="number"
        bind:value={quantity}
        min="0.00000001"
        step="any"
        required
      /></label
    ><button class="primary" disabled={working}>Place paper order</button>
  </form>
{:else if mode === "alert"}<form
    class="actions"
    on:submit|preventDefault={() =>
      send("alerts/create", { metric, op, target })}
  >
    <label
      >Alert on<select bind:value={metric}
        ><option value="price">Price (USD)</option><option value="rsi"
          >RSI (14) · {$frame}</option
        ></select
      ></label
    ><label
      >Condition<select bind:value={op}
        ><option value="<">Below</option><option value=">">Above</option
        ></select
      ></label
    >
    <label
      >Threshold<input
        type="number"
        bind:value={target}
        min="0.00000001"
        max={metric === "rsi" ? 100 : undefined}
        step="any"
        required
      /></label
    ><button class="primary" disabled={working}>Create alert</button>
  </form>
{:else}<form
    class="actions"
    on:submit|preventDefault={() =>
      send("points/predict", { hours, direction })}
  >
    <label
      >Direction<select bind:value={direction}
        ><option>UP</option><option>DOWN</option></select
      ></label
    ><label
      >Horizon<select bind:value={hours}
        >{#each settings.horizons as h}<option value={h}>{h} hours</option
          >{/each}</select
      ></label
    ><button class="primary" disabled={working}>Record prediction</button>
  </form>
  <p class="muted">
    Scored at the first quarter-hour close on or after the horizon.
  </p>
  {#each snapshot.ta.patterns as pattern}<button
      disabled={working}
      on:click={() =>
        send("points/pattern", { pattern, time: snapshot.candles.at(-1).time })}
      >Confirm {pattern}</button
    >{/each}
{/if}
