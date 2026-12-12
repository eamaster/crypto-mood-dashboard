<script>
  import { accountHref } from "../../lib/config";
  import { guest } from "../../ui/state";
  import Room from "../../ui/Room.svelte";
</script>

<svelte:head><title>Community chat · Crypto Mood</title></svelte:head>
{#if $guest}
  {#key $guest.memberId}<Room memberId={$guest.memberId} publicHandle={$guest.handle} />{/key}
{:else}
  <section class="surface community-panel">
    <h1>Community chat</h1>
    <p>Start as Guest or sign in to join the conversation.</p>
    <a href={accountHref}>Sign in</a>
  </section>
{/if}
