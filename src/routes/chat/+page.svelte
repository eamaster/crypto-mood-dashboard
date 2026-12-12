<script>
  import { page } from "$app/stores";
  import { base } from "$app/paths";
  import { WORKER_URL } from "../../lib/config";
  import { guest } from "../../ui/state";
  import Room from "../../ui/Room.svelte";
</script>

<svelte:head><title>Community chat · Crypto Mood</title></svelte:head>
{#if !base && $guest}
  {#key $guest.memberId}<Room memberId={$guest.memberId} publicHandle={$guest.handle} />{/key}
{:else}
  <section class="surface community-panel">
    <h1>Community chat</h1>
    {#if base}<a href={WORKER_URL + "/chat" + $page.url.search}>Open the chatroom</a>
    {:else}<p>Start as Guest or sign in to join the conversation.</p>
      <a href="/account">Sign in</a>{/if}
  </section>
{/if}
