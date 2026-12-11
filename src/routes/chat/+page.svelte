<script>
  import { base } from "$app/paths";
  import { WORKER_URL } from "../../lib/config";
  import { guest } from "../../ui/state";
  import Room from "../../ui/Room.svelte";
</script>

<svelte:head><title>Community chat · Crypto Mood</title></svelte:head>
<section class="surface community-panel">
  <h1>Community chat</h1>
  {#if base}<a href={WORKER_URL + "/chat"}>Open the chatroom</a>
  {:else if $guest}{#key $guest.alias}<Room />{/key}
  {:else}<p>Start as Guest or sign in to read and post messages.</p>
    <a href="/account">Sign in</a>{/if}
</section>
