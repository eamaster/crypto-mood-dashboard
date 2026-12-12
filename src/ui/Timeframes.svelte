<script>
  import { frame } from "./state";
  import { frames } from "../config/constants";
  export let disabled = false;
</script>

<div class="segments" role="group" aria-label="Market timeframe">
  {#each Object.keys(frames) as period}
    <button
      type="button"
      {disabled}
      aria-pressed={$frame === period}
      on:click={() => frame.set(period)}>{period}</button
    >
  {/each}
</div>
