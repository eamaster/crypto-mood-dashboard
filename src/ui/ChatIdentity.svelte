<script>
  import { guest, api, loadGuest } from "./state";
  import { community } from "../config/community";
  let open = false,
    value = "",
    feedback = "",
    busy = false;
  async function save(handle) {
    busy = true;
    feedback = "";
    try {
      await api("/api/chat/handle", { handle });
      await loadGuest();
      open = false;
    } catch (e) {
      feedback = e.message;
    } finally {
      busy = false;
    }
  }
</script>

{#if $guest}
  <div class="identity">
    <span>Public chat ID</span><strong>@{$guest.handle}</strong>
    {#if $guest.username && $guest.username !== $guest.handle}
      <small>Sign-in username · {$guest.username}</small>
      <button disabled={busy} on:click={() => save($guest.username)}
        >Use @{$guest.username} publicly</button
      >
    {/if}
    <button
      disabled={busy}
      on:click={() => {
        open = !open;
        value = $guest.handle;
        feedback = "";
      }}>{open ? "Cancel" : "Edit public ID"}</button
    >
    {#if open}<form on:submit|preventDefault={() => save(value)}>
        <label
          >New public ID<input
            bind:value
            pattern={community.usernamePattern}
            required
          /></label
        ><button disabled={busy}>Save ID</button>
      </form>{/if}
    {#if feedback}<small role="status">{feedback}</small>{/if}
  </div>
{/if}

<style>
  .identity {
    display: grid;
    gap: 0.45rem;
    margin: 0.7rem 0;
    overflow-wrap: anywhere;
  }
  .identity strong {
    color: var(--accent);
  }
  .identity span,
  .identity small {
    color: var(--quiet);
  }
  input {
    width: 100%;
    min-width: 0;
  }
  button {
    width: fit-content;
    max-width: 100%;
    white-space: normal;
  }
</style>
