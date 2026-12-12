<script>
  import { onMount } from "svelte";
  import { api } from "./state";
  import { spaceRules, spaceRoutes } from "../config/spaces";
  export let open,
    current,
    disabled = false;
  let rooms = [],
    feeds = [],
    next = null,
    busy = false,
    error = "",
    title = "",
    kind = "group",
    joinedOnly = false;
  async function list(after = "") {
    const data = await api(
      spaceRoutes.list +
        "?" +
        new URLSearchParams({ after, joined: joinedOnly ? "1" : "0" }),
    );
    rooms = after ? [...rooms, ...data.rooms] : data.rooms;
    feeds = data.feeds;
    next = data.next;
  }
  async function run(fn) {
    if (busy) return;
    error = "";
    busy = true;
    try {
      await fn();
    } catch (e) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  function create() {
    return run(async () => {
      const room = await api(spaceRoutes.create, { title, kind });
      title = "";
      await list();
      await open(room);
    });
  }
  function membership(room) {
    return run(async () => {
      const { joined } = await api(spaceRoutes.membership, {
        id: room.id,
        join: !room.joined,
      });
      const updated = { ...room, joined };
      if (room.kind === "news")
        feeds = feeds.map((r) => (r.id === room.id ? updated : r));
      else
        rooms = rooms
          .map((r) => (r.id === room.id ? updated : r))
          .filter((r) => !joinedOnly || r.joined);
      if (joined) await open(updated);
      else if (current === room.id) await open(null);
    });
  }
  onMount(() => {
    run(() => list());
  });
</script>

{#each [[rooms, "Groups & channels"], [feeds, "News channels"]] as [items, label]}
  <details>
    <summary>{label}</summary>
    {#if label === "Groups & channels"}<label
        ><input
          type="checkbox"
          checked={joinedOnly}
          disabled={busy}
          on:change={(e) => {
            joinedOnly = e.currentTarget.checked;
            run(() => list());
          }}
        /> My spaces only</label
      >{/if}
    {#each items as room (room.id)}
      <div class="space-row">
        {#if room.joined}<button
            class:chosen={current === room.id}
            disabled={disabled || busy}
            on:click={() => open(room)}>{room.title}</button
          >
        {:else}<span>{room.title}</span>{/if}
        {#if !room.owned}<button
            aria-label={(room.joined ? "Leave " : "Join ") + room.title}
            disabled={busy || disabled}
            on:click={() => membership(room)}
            >{room.joined
              ? "Leave"
              : room.kind === "group"
                ? "Join"
                : "Subscribe"}</button
          >{/if}
      </div>
    {/each}
    {#if label === "Groups & channels"}
      {#if next}<button disabled={busy} on:click={() => run(() => list(next))}
          >More spaces</button
        >{/if}
      <form on:submit|preventDefault={create}>
        <label
          >Space type<select bind:value={kind}
            ><option value="group">Discussion group</option><option
              value="channel">Broadcast channel</option
            ></select
          ></label
        >
        <label
          >Name<input
            bind:value={title}
            required
            maxlength={spaceRules.nameLength}
          /></label
        >
        <small
          >Anyone can join. {kind === "group"
            ? "Members can post."
            : "Only you can publish."}</small
        >
        <button disabled={busy || disabled || !title.trim()}
          >Create {kind}</button
        >
      </form>
    {/if}
  </details>
{/each}
{#if error}<p role="status">
    {error}
    <button disabled={busy} on:click={() => run(() => list())}
      >Refresh directory</button
    >
  </p>{/if}

<style>
  details {
    padding: 0.6rem 0;
    border-bottom: 1px solid var(--line);
  }
  summary {
    cursor: pointer;
    color: var(--accent);
    font-weight: 600;
  }
  form,
  .space-row {
    display: grid;
    gap: 0.4rem;
    margin: 0.65rem 0;
  }
  .space-row {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    overflow-wrap: anywhere;
  }
  .space-row button {
    padding: 0.4rem;
    min-height: 44px;
  }
  .chosen {
    border-color: var(--accent);
  }
</style>
