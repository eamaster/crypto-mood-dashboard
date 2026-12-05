<script>
  import GuestActions from "../../ui/GuestActions.svelte";
  import { guest, api, loadGuest, notice } from "../../ui/state";
  async function remove(id) {
    try {
      await api("/api/alerts/delete", { id });
      await loadGuest();
    } catch (e) {
      notice.set(e.message);
    }
  }
</script>

<small>MARKET MONITOR</small>
<h1>Price alerts</h1>
<section class="surface">
  <h2>New threshold</h2>
  <GuestActions mode="alert" />
  <p>
    Thresholds are checked every five minutes. Triggered alerts appear when your
    dashboard refreshes.
  </p>
</section>
{#if $guest}<section class="surface">
    <h2>Your alerts</h2>
    {#each $guest.alerts as a}<div class="line">
        <span>{a.coin} · {a.metric} {a.op} {a.target}</span><strong
          >{a.triggered ? "Triggered" : "Active"}</strong
        ><button on:click={() => remove(a.id)}>Remove</button>
      </div>{:else}<p>No alerts yet.</p>{/each}
  </section>{/if}
