<script>
  import { onMount, tick } from "svelte";
  import { api, loadGuest } from "./state";
  import { community } from "../config/community";
  import { emojiGroups } from "../config/emoji";
  import ChatNotifications from "./ChatNotifications.svelte";
  export let memberId, publicHandle;
  let editing = false, chosen = "", handleIssue = "", saving = false;
  const handle = name => "@" + name;
  async function saveHandle() {
    if (saving) return;
    saving = true; handleIssue = "";
    try {
      await api("/api/chat/handle", {handle:chosen});
      await loadGuest(); await poll(); editing=false;
    } catch (e) { handleIssue=e.message; }
    finally { saving=false; }
  }
  let replying = null,
    picker = false,
    details = false,
    searchOpen = false;
  let query = "",
    group = Object.keys(emojiGroups)[0];

  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const date = new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  $: participants = new Map([...messages.map(m => [m.memberId, m.handle]), [memberId, publicHandle]]);
  $: visible = messages.filter(
    (m) =>
      !query.trim() ||
      (handle(m.handle) + " " + m.message)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function reply(message) {
    replying = message;
    pendingKey = "";
    picker = false;
    input.focus();
  }
  function keyboard(event) {
    if (event.key === "Escape") {
      picker = false;
      return;
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      matchMedia("(pointer:fine)").matches
    ) {
      event.preventDefault();
      send();
    }
  }
  let messages = [],
    draft = "",
    error = "",
    sendError = "",
    sending = false,
    loading = true,
    pendingKey = "",
    feed,
    input;
  let active = true,
    version = 0,
    polling = false;
  async function update(post = false) {
    const revision = ++version;
    try {
      const rows = post
        ? await api("/api/chat/send", {
            text: draft,
            key: pendingKey,
            replyTo: replying?.id,
          })
        : await api("/api/chat");
      if (!active || revision !== version) return;
      const follow =
        post ||
        !messages.length ||
        feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;
      messages = rows;
      error = "";
      if (post) {
        replying = null;
        picker = false;
        draft = "";
        pendingKey = "";
      }
      await tick();
      if (follow && feed) feed.scrollTop = feed.scrollHeight;
    } catch (e) {
      if (active && revision === version) {
        if (post) sendError = e.message;
        else error = e.message;
      }
    } finally {
      if (active && revision === version) loading = false;
    }
  }
  async function poll() {
    if (polling || sending || document.hidden) return;
    polling = true;
    try {
      await update();
    } finally {
      polling = false;
    }
  }
  async function send() {
    if (sending || !draft.trim()) return;
    sendError = "";
    sending = true;
    pendingKey ||= crypto.randomUUID();
    try {
      await update(true);
    } finally {
      sending = false;
    }
  }
  function emoji(value) {
    const start = input.selectionStart,
      end = input.selectionEnd;
    const next = draft.slice(0, start) + value + draft.slice(end);
    if (next.length > community.messageLimit) return;
    picker = false;
    draft = next;
    pendingKey = "";
    tick().then(() => {
      input.focus();
      input.setSelectionRange(start + value.length, start + value.length);
    });
  }
  onMount(() => {
    poll();
    const timer = setInterval(poll, community.pollMs);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  });
</script>

<section class="messenger" aria-label="Community chat">
  <aside class:expanded={details} class="room-sidebar">
    <h2>Room details</h2>
    <div class="room-identity">
      <span class="avatar self">#</span>
      <div>
        <small>Your public ID</small><strong>{handle(publicHandle)}</strong>
      </div>
    </div>
    <button on:click={()=>{editing=!editing; chosen=publicHandle;handleIssue="";}}>Edit public ID</button>
    {#if editing}<form on:submit|preventDefault={saveHandle}>
      <label>Public chat ID<input bind:value={chosen} pattern={community.usernamePattern} required /></label>
      <button disabled={saving}>Save ID</button><small role="status">{handleIssue}</small>
    </form>{/if}
    <ChatNotifications />
    <h3>Recent participants</h3>
    <ul>
      {#each Array.from(participants) as [id,name]}<li>
          <span class="avatar">{name.slice(0,2).toUpperCase()}</span>{handle(name)}
          {id === memberId ? "· You" : ""}
        </li>{/each}
    </ul>
  </aside>
  <div class="conversation">
    <header class="room-heading">
      <span class="avatar room-icon" aria-hidden="true">#</span>
      <div>
        <h1>Community chat</h1>
        <small
          >{error
            ? "Reconnecting…"
            : loading
              ? "Connecting…"
              : "Market discussion"}</small
        >
      </div>
      <button
        class="details-button"
        aria-expanded={details}
        on:click={() => (details = !details)}>Info</button
      >
      <button
        aria-expanded={searchOpen}
        on:click={() => {
          searchOpen = !searchOpen;
          query = "";
        }}>Search</button
      >
    </header>
    {#if searchOpen}<input
        class="room-search"
        type="search"
        aria-label="Search recent messages or trader IDs"
        placeholder="Search recent messages or trader IDs"
        bind:value={query}
      />{/if}
    <!-- The history is focusable for keyboard scrolling. -->
    <!-- svelte-ignore a11y-no-noninteractive-tabindex -->
    <div
      class="conversation-feed"
      role="region"
      aria-label="Recent messages"
      tabindex="0"
      bind:this={feed}
    >
      {#each visible as m, i (m.id)}
        {#if !i || date.format(m.created) !== date.format(visible[i - 1].created)}<div
            class="date-marker"
          >
            {date.format(m.created)}
          </div>{/if}
        <article class:own={m.mine} class="bubble">
          <strong>{handle(m.handle)}{m.mine ? " · You" : ""}</strong>
          {#if m.replyId}<blockquote>
              <b>{handle(m.replyHandle)}</b><span dir="auto">{m.replyText}</span
              >
            </blockquote>{/if}
          <p dir="auto">{m.message}</p>
          <div class="bubble-foot">
            <time datetime={new Date(m.created).toISOString()}
              >{time.format(m.created)}</time
            >
            <button
              disabled={sending}
              on:click={() => reply(m)}
              aria-label={"Reply to " + handle(m.handle)}>↩ Reply</button
            >
          </div>
        </article>
      {:else}<p class="room-empty">
          {query
            ? "No matching messages."
            : loading
              ? "Loading messages…"
              : error
                ? "Waiting for connection."
                : "Send the first message."}
        </p>{/each}
    </div>
    <form class="composer" on:submit|preventDefault={send}>
      {#if sendError || error}<div role="status">
          {sendError ||
            "Connection interrupted. Your conversation will refresh automatically."}
        </div>{/if}
      {#if replying}<div class="reply-preview">
          <div>
            <strong>Reply to {handle(replying.handle)}</strong><span
              >{replying.message}</span
            >
          </div>
          <button
            type="button"
            disabled={sending}
            aria-label="Cancel reply"
            on:click={() => {
              replying = null;
              pendingKey = "";
            }}>×</button
          >
        </div>{/if}
      {#if picker}<section class="emoji-picker" aria-label="Emoji picker">
          <div class="emoji-tabs">
            {#each Object.keys(emojiGroups) as category}<button
                type="button"
                aria-pressed={group === category}
                on:click={() => (group = category)}>{category}</button
              >{/each}
          </div>
          <div class="emoji-grid">
            {#each emojiGroups[group].split(" ") as value}<button
                type="button"
                aria-label={"Insert " + value}
                on:click={() => emoji(value)}>{value}</button
              >{/each}
          </div>
        </section>{/if}
      <div class="compose-line">
        <button
          type="button"
          aria-expanded={picker}
          aria-label="Choose emoji"
          disabled={sending}
          on:click={() => (picker = !picker)}>☺</button
        >
        <textarea
          bind:this={input}
          bind:value={draft}
          aria-label="Message"
          placeholder="Write a message…"
          rows="1"
          maxlength={community.messageLimit}
          disabled={sending}
          on:input={() => (pendingKey = "")}
          on:keydown={keyboard}
        ></textarea>
        <button
          class="primary"
          aria-label="Send message"
          disabled={sending || !draft.trim()}>Send ➤</button
        >
      </div>
    </form>
  </div>
</section>

<style>
  .messenger {
    display: grid;
    grid-template-columns: minmax(12rem, 23%) minmax(0, 1fr);
    height: clamp(28rem, 73dvh, 54rem);
    border: 1px solid var(--line);
    border-radius: 1.2rem;
    overflow: hidden;
    background: var(--panel);
  }
  .room-sidebar {overflow-wrap:anywhere;}
  .room-sidebar input {max-width:100%;}
  .room-sidebar {
    padding: 1.25rem;
    border-inline-end: 1px solid var(--line);
    overflow: auto;
  }
  .room-sidebar h2 {
    font-size: 1.1rem;
  }
  .room-sidebar h3 {
    font-size: 0.85rem;
    margin: 1.5rem 0 0.6rem;
    color: var(--quiet);
  }
  .room-identity,
  li,
  .room-heading,
  .compose-line,
  .bubble-foot,
  .reply-preview {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }
  .room-identity strong,
  .reply-preview span,
  blockquote span {
    display: block;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li {
    padding: 0.4rem 0;
    font-size: 0.88rem;
  }
  .avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    background: color-mix(in srgb, var(--blue) 20%, var(--panel));
    color: var(--blue);
    font-weight: 700;
  }
  .self,
  .room-icon {
    background: var(--accent);
    color: var(--bg);
  }
  .room-icon {
    width: 2.6rem;
    height: 2.6rem;
    font-size: 1.35rem;
  }
  .conversation {
    min-height: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .room-heading,
  .composer {
    padding: 0.75rem 1rem;
    background: var(--panel);
  }
  .room-heading {
    border-bottom: 1px solid var(--line);
  }
  .room-heading > div {
    flex: 1;
  }
  .room-heading h1 {
    font-size: clamp(1.05rem, 2vw, 1.55rem);
    margin: 0;
    letter-spacing: -0.03em;
  }
  .details-button {
    display: none;
  }
  .conversation-feed {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 1rem clamp(0.75rem, 3vw, 2rem);
    background:
      radial-gradient(
        ellipse at top left,
        color-mix(in srgb, var(--blue) 8%, transparent),
        transparent 65%
      ),
      var(--bg);
  }
  .bubble {
    width: fit-content;
    max-width: 85%;
    padding: 0.55rem 0.8rem 0.12rem;
    margin: 0.5rem 0;
    border-radius: 1rem 1rem 1rem 0.25rem;
    background: var(--panel);
    border: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
  .bubble.own {
    margin-inline-start: auto;
    border-radius: 1rem 1rem 0.25rem 1rem;
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }
  .bubble > strong {
    font-size: 0.76rem;
    color: var(--blue);
  }
  .own > strong {
    color: var(--accent);
  }
  .bubble p {
    margin: 0.2rem 0;
    white-space: pre-wrap;
  }
  .bubble-foot {
    justify-content: flex-end;
    color: var(--quiet);
    font-size: 0.72rem;
  }
  .bubble-foot button {
    border: 0;
    background: transparent;
    color: var(--quiet);
    font-size: 0.8rem;
    padding: 0.1rem 0.3rem;
  }
  .date-marker,
  .room-empty {
    text-align: center;
    color: var(--quiet);
    font-size: 0.8rem;
    margin: 0.8rem;
  }
  .composer {
    border-top: 1px solid var(--line);
    position: relative;
  }
  .compose-line textarea,
  .room-search {
    background: var(--bg);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 0.7rem;
    padding: 0.6rem;
    font: inherit;
    min-width: 0;
  }
  .compose-line textarea {
    resize: vertical;
    min-height: 44px;
    max-height: 8rem;
    flex: 1;
  }
  .compose-line button,
  .room-heading button,
  .emoji-picker button {
    min-height: 44px;
  }
  .compose-line > button:first-child {
    font-size: 1.35rem;
  }
  .room-search {
    margin: 0.4rem 0.8rem;
  }
  blockquote,
  .reply-preview {
    margin: 0.3rem 0;
    padding: 0.3rem 0.6rem;
    border-inline-start: 3px solid var(--blue);
    background: color-mix(in srgb, var(--blue) 8%, transparent);
    font-size: 0.82rem;
  }
  blockquote span,
  .reply-preview span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .reply-preview > div {
    flex: 1;
    min-width: 0;
  }
  .emoji-picker {
    position: absolute;
    bottom: 100%;
    left: 0.5rem;
    width: min(22rem, calc(100% - 1rem));
    max-height: 35dvh;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    padding: 0.5rem;
    border-radius: 0.9rem;
    box-shadow: 0 0.5rem 1.5rem #0003;
  }
  .emoji-tabs,
  .emoji-grid {
    display: flex;
    flex-wrap: wrap;
  }
  .emoji-picker button {
    border: 0;
    background: transparent;
    padding: 0.35rem;
  }
  .emoji-tabs button[aria-pressed="true"] {
    color: var(--accent);
    text-decoration: underline;
  }
  .emoji-grid button {
    font-size: 1.25rem;
    min-width: 44px;
  }
  @media (max-width: 700px) {
    .messenger {
      display: flex;
      flex-direction: column;
      height: clamp(21rem, 70dvh, 48rem);
      border-radius: 0.75rem;
    }
    .room-sidebar {
      display: none;
      max-height: 25%;
      border-bottom: 1px solid var(--line);
    }
    .room-sidebar.expanded,
    .details-button {
      display: block;
    }
    .conversation {
      flex: 1;
    }
    .composer,
    .room-heading {
      padding: 0.45rem;
    }
    .bubble {
      max-width: 92%;
    }
    .compose-line,
    .room-heading {
      gap: 0.35rem;
    }
  }
</style>
