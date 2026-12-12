<script>
  import { onMount } from "svelte";
  import { api } from "./state";
  import { spaceRules, spaceRoutes } from "../config/spaces";
  import { SUPPORTED_COINS } from "../config/constants";
  export let news,
    open,
    current,
    disabled = false;
  let rooms = [],
    feeds = [],
    next = null,
    busy = false,
    error = "",
    title = "",
    kind = "group",
    joinedOnly = false,
    filter = "",
    creating = false;
  $: query = filter.trim().toLowerCase();
  $: visibleFeeds = feeds
    .filter((item) =>
      (item.title + " " + SUPPORTED_COINS[item.coin].symbol)
        .toLowerCase()
        .includes(query),
    )
    .sort((a, b) => Number(b.joined) - Number(a.joined));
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
      creating = false;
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

<h3>{news ? "News channels" : "Groups & channels"}</h3>
{#if news}
  <input
    type="search"
    aria-label="Find news channel"
    placeholder="Search coin or symbol"
    bind:value={filter}
  />
{:else}
  <button
    class="new"
    aria-expanded={creating}
    on:click={() => (creating = !creating)}
    >{creating ? "Cancel" : "+ New space"}</button
  >
  {#if creating}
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
      <button disabled={busy || disabled || !title.trim()}>Create {kind}</button
      >
    </form>
  {:else}
    <label class="joined"
      ><input
        type="checkbox"
        checked={joinedOnly}
        disabled={busy}
        on:change={(e) => {
          joinedOnly = e.currentTarget.checked;
          run(() => list());
        }}
      /> My spaces only</label
    >
  {/if}
{/if}
{#if news || !creating}
  {#each news ? visibleFeeds : rooms as room (room.id)}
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
  {:else}
    <small
      >{busy
        ? "Loading…"
        : news
          ? "No matching channels."
          : "No spaces here yet."}</small
    >
  {/each}
  {#if !news && next}<button
      disabled={busy}
      on:click={() => run(() => list(next))}>More spaces</button
    >{/if}
{/if}
{#if error}<p role="status">
    {error}
    <button disabled={busy} on:click={() => run(() => list())}
      >Refresh directory</button
    >
  </p>{/if}

<style>
  h3 {
    margin: 0.8rem 0;
    font-size: 0.9rem;
  }
  input:not([type="checkbox"]),
  select,
  .new {
    min-width: 0;
    width: 100%;
    min-height: 44px;
  }
  form label {
    display: grid;
    gap: 0.3rem;
    min-width: 0;
  }
  .joined {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    min-height: 44px;
  }
  form,
  .space-row {
    display: grid;
    gap: 0.4rem;
    margin: 0.45rem 0;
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
