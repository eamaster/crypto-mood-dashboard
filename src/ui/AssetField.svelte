<script>
  import { coin } from "./state";
  import { SUPPORTED_COINS } from "../config/constants";
  export let disabled = false;
</script>

<label>
  Asset
  <select bind:value={$coin} {disabled}>
    {#each Object.values(SUPPORTED_COINS) as item}
      <option value={item.id}>{item.name} ({item.symbol})</option>
    {/each}
  </select>
</label>

<style>
  label {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
  }
  select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
  }
</style>
