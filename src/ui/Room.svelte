<script>
  import { onMount, tick } from "svelte";
  import { api, coin } from "./state";
  import { community } from "../config/community";
  import { emojiGroups } from "../config/emoji";
  import { base } from "$app/paths";
  import { SUPPORTED_COINS } from "../config/constants";
  import ChatIdentity from "./ChatIdentity.svelte";
  import PushNotifications from "./PushNotifications.svelte";
  import SpaceDirectory from "./SpaceDirectory.svelte";
  import NewsChannel from "./NewsChannel.svelte";
  $: threadAddress = target?.kind
    ? { space: target.id }
    : target
      ? { peer: target.id }
      : {};
  $: canPost = !target?.kind || target.kind === "group" || target.owned;
  export let memberId, publicHandle;
  const handle = (name) => "@" + name;
  let target = null,
    inbox = [],
    address = "",
    modifying = null,
    removing = null,
    attach = false;
  let lookupBusy = false,
    lookupIssue = "",
    lookupVersion = 0;
  $: lookupHandle = address.trim().replace(/^@/, "");
  function resetLookup() {
    lookupVersion++;
    lookupIssue = "";
    lookupBusy = false;
  }
  const drafts = new Map();
  const panels = [
    ["direct", "Direct", "Direct messages"],
    ["spaces", "Spaces", "Groups & channels"],
    ["news", "News", "News channels"],
    ["settings", "Settings", "My identity & notifications"],
  ];
  let panel = "direct",
    panelBody,
    backButton,
    chatsButton;
  async function toggleDirectory(show) {
    details = show;
    await tick();
    if (show) refreshInbox();
    (show ? backButton : chatsButton)?.focus({ preventScroll: true });
  }
  async function selectThread(person) {
    if (sending) return;
    resetLookup();
    drafts.set(target?.id ?? 0, { text: modifying ? "" : draft, attach });
    target = person;
    version++;
    messages = [];
    loading = true;
    replying = modifying = removing = null;
    picker = searchOpen = false;
    if (details) toggleDirectory(false);
    pendingKey = query = error = sendError = "";
    const previous = drafts.get(person?.id ?? 0);
    draft = previous?.text || "";
    attach = previous?.attach || false;
    await tick();
    if (person?.kind === "news") {
      loading = false;
      return;
    }
    await update();
  }
  async function findMember() {
    const name = lookupHandle;
    if (!name || sending || lookupBusy) return;
    const revision = ++lookupVersion;
    lookupBusy = true;
    lookupIssue = "";
    try {
      const person = await api(
        "/api/chat/member?handle=" + encodeURIComponent(name),
      );
      if (!active || revision !== lookupVersion) return;
      address = "";
      await selectThread(person);
    } catch (e) {
      if (revision === lookupVersion) lookupIssue = e.message;
    } finally {
      if (revision === lookupVersion) lookupBusy = false;
    }
  }
  function edit(m) {
    modifying = m;
    replying = null;
    draft = m.message;
    pendingKey = "";
    input.focus();
  }
  async function remove(m) {
    sending = true;
    try {
      await api("/api/chat/delete", {
        id: m.id,
        revision: m.edited,
        ...threadAddress,
      });
      removing = null;
      await update();
    } catch (e) {
      sendError = e.message;
    } finally {
      sending = false;
    }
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
  $: participants = new Map([
    ...messages.map((m) => [m.memberId, m.handle]),
    [memberId, publicHandle],
  ]);
  $: visible = messages.filter(
    (m) =>
      !query.trim() ||
      (handle(m.handle) + " " + m.message)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function reply(message) {
    modifying = null;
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
  let inboxBusy = false,
    inboxIssue = "";
  async function refreshInbox() {
    if (inboxBusy || panel !== "direct" || !panelBody?.clientHeight) return;
    inboxBusy = true;
    try {
      inbox = await api("/api/chat/inbox");
      inboxIssue = "";
    } catch {
      inboxIssue = "Inbox update interrupted. Retrying…";
    } finally {
      inboxBusy = false;
    }
  }
  async function update(post = false) {
    const revision = ++version;
    try {
      const rows = post
        ? await api(modifying ? "/api/chat/edit" : "/api/chat/send", {
            id: modifying?.id,
            revision: modifying?.edited,
            ...threadAddress,
            asset: attach ? $coin : null,
            text: draft,
            key: pendingKey,
            replyTo: replying?.id,
          })
        : await api(
            "/api/chat" +
              (target ? "?" + new URLSearchParams(threadAddress) : ""),
          );
      if (!active || revision !== version) return;
      const follow =
        post ||
        !messages.length ||
        feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;
      messages = rows;
      error = "";
      if (post) {
        modifying = null;
        attach = false;
        replying = null;
        picker = false;
        draft = "";
        pendingKey = "";
      }
      await tick();
      if (!active || revision !== version) return;
      if (follow && feed) feed.scrollTop = feed.scrollHeight;
      if (post) refreshInbox();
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
    refreshInbox();
    if (target?.kind === "news" || (details && !feed?.clientHeight)) return;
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
    const asset = new URL(location.href).searchParams.get("asset");
    if (asset && Object.hasOwn(SUPPORTED_COINS, asset)) {
      coin.set(asset);
      attach = true;
    }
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
    <div class="directory-title">
      <h2>Conversations</h2>
      <button
        class="details-button"
        bind:this={backButton}
        on:click={() => toggleDirectory(false)}>Back</button
      >
    </div>
    <button
      class:selected={!target}
      class="thread"
      disabled={sending}
      on:click={() => selectThread(null)}># Market floor</button
    >
    <div class="panel-choices" role="group" aria-label="Chat directory">
      {#each panels as [key, label, description]}
        <button
          aria-label={description}
          title={description}
          aria-pressed={panel === key}
          on:click={() => {
            panel = key;
            panelBody.scrollTop = 0;
            refreshInbox();
          }}>{label}</button
        >
      {/each}
    </div>
    <div class="directory-content" bind:this={panelBody}>
      {#if panel === "settings"}
        <h3>My identity &amp; notifications</h3>
        <ChatIdentity />
        <PushNotifications />
      {:else if panel === "spaces" || panel === "news"}
        <SpaceDirectory
          open={selectThread}
          current={target?.id}
          disabled={sending}
          news={panel === "news"}
        />
      {:else}
        <h3>Direct messages</h3>
        <form class="lookup" on:submit|preventDefault={findMember}>
          <input
            aria-label="Member public ID"
            placeholder="@public_id"
            required
            bind:value={address}
            on:input={resetLookup}
            autocapitalize="none"
            spellcheck="false"
            aria-describedby={lookupIssue ? "dm-lookup-status" : undefined}
          /><button disabled={sending || lookupBusy || !lookupHandle}
            >{lookupBusy ? "Opening…" : "Open"}</button
          >
        </form>
        {#if lookupIssue}<p id="dm-lookup-status" role="status">
            {lookupIssue}
          </p>{/if}
        {#if inboxIssue}<small role="status">{inboxIssue}</small>{/if}
        {#each inbox as person}<button
            class="thread"
            disabled={sending}
            class:selected={target?.id === person.id}
            on:click={() => selectThread(person)}
          >
            <strong>@{person.handle}</strong><small>{person.preview}</small
            ></button
          >{/each}
        <h3>Recent participants</h3>
        <ul>
          {#each Array.from(participants) as [id, name]}<li>
              <span class="avatar">{name.slice(0, 2).toUpperCase()}</span
              >{handle(name)}
              {#if id === memberId}
                · You{:else}<button
                  disabled={sending}
                  aria-label={"Message @" + name}
                  on:click={() => selectThread({ id, handle: name })}>DM</button
                >{/if}
            </li>{/each}
        </ul>
      {/if}
    </div>
  </aside>
  <div class="conversation">
    <header class="room-heading">
      <span class="avatar room-icon" aria-hidden="true"
        >{target?.kind
          ? "#"
          : target
            ? target.handle.slice(0, 2).toUpperCase()
            : "↗"}</span
      >
      <div>
        <h1>
          {target?.title || (target ? "@" + target.handle : "Market floor")}
        </h1>
        <small
          >{error
            ? "Reconnecting…"
            : loading
              ? "Connecting…"
              : target?.kind
                ? target.kind === "group"
                  ? "Group discussion"
                  : target.kind === "news"
                    ? "News feed"
                    : "Broadcast channel"
                : target
                  ? "Private conversation"
                  : "Community chat · Paper trading"}</small
        >
      </div>
      <button
        class="details-button"
        aria-expanded={details}
        bind:this={chatsButton}
        on:click={() => toggleDirectory(true)}>Chats</button
      >
      {#if target?.kind !== "news"}<button
          aria-expanded={searchOpen}
          on:click={() => {
            searchOpen = !searchOpen;
            query = "";
          }}>Search</button
        >{/if}
    </header>
    {#if target?.kind === "news"}{#key target.id}<NewsChannel
          asset={target.coin}
        />{/key}{:else}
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
                <b>{handle(m.replyHandle)}</b><span dir="auto"
                  >{m.replyText}</span
                >
              </blockquote>{/if}
            {#if m.asset}<a
                class="asset-tag"
                href={base + "/portfolio"}
                on:click={() => coin.set(m.asset)}
                >{SUPPORTED_COINS[m.asset]?.symbol} · Paper trade ↗</a
              >{/if}
            <p dir="auto">{m.message}</p>
            <div class="bubble-foot">
              <time datetime={new Date(m.created).toISOString()}
                >{time.format(m.created)}</time
              >
              {#if m.edited}<small>Edited</small>{/if}
              {#if m.mine}
                <button disabled={sending} on:click={() => edit(m)}>Edit</button
                >
                {#if removing === m.id}<button
                    disabled={sending}
                    on:click={() => remove(m)}>Confirm delete</button
                  ><button on:click={() => (removing = null)}>Keep</button>
                {:else}<button
                    disabled={sending}
                    on:click={() => (removing = m.id)}>Delete</button
                  >{/if}
              {/if}
              {#if canPost}<button
                  disabled={sending}
                  on:click={() => reply(m)}
                  aria-label={"Reply to " + handle(m.handle)}>↩ Reply</button
                >{/if}
            </div>
          </article>
        {:else}<p class="room-empty">
            {query
              ? "No matching messages."
              : loading
                ? "Loading messages…"
                : error
                  ? "Waiting for connection."
                  : canPost
                    ? "Send the first message."
                    : "No posts yet."}
          </p>{/each}
      </div>
      {#if canPost}<form class="composer" on:submit|preventDefault={send}>
          {#if sendError || error}<div role="status">
              {sendError ||
                "Connection interrupted. Your conversation will refresh automatically."}
            </div>{/if}
          {#if modifying}<div class="reply-preview">
              Editing your message <button
                type="button"
                on:click={() => {
                  modifying = null;
                  draft = "";
                }}>Cancel edit</button
              >
            </div>
          {:else}<label class="ticker-toggle"
              ><input
                type="checkbox"
                bind:checked={attach}
                disabled={sending}
              />
              Discuss {SUPPORTED_COINS[$coin].symbol}</label
            >{/if}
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
              aria-label={modifying ? "Save changes" : "Send message"}
              disabled={sending || !draft.trim()}
              >{modifying ? "Save" : "Send ➤"}</button
            >
          </div>
        </form>{:else}<p class="room-empty">
          {error || "Only the channel owner can publish."}
        </p>{/if}{/if}
  </div>
</section>

<style>
  .asset-tag {
    padding: 0.2rem 0.6rem;
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
    border-radius: 2rem;
    text-decoration: none;
    font-weight: 650;
  }
  .directory-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .panel-choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.35rem;
    padding: 0.5rem 0 0.8rem;
    border-bottom: 1px solid var(--line);
  }
  .panel-choices button {
    font-size: 0.88rem;
    padding: 0.45rem;
  }
  .directory-content {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
  }
  .directory-content :global(button),
  .room-sidebar button {
    min-height: 44px;
  }
  .directory-content :global(button) {
    max-width: 100%;
  }
  .directory-content :global(input) {
    max-width: 100%;
  }
  .directory-content :global(button[aria-pressed]) {
    margin-top: 1rem;
  }

  .thread {
    width: 100%;
    text-align: left;
    border-radius: 0.75rem;
    margin: 0.2rem 0;
    padding: 0.55rem 0.75rem;
  }
  .thread.selected {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--panel));
  }
  .thread small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lookup {
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content;
    align-items: center;
    gap: 0.35rem;
  }
  .lookup button {
    white-space: nowrap;
    overflow-wrap: normal;
    min-height: 44px;
  }
  .lookup input {
    min-height: 44px;
    min-width: 0;
    width: 100%;
  }
  .ticker-toggle,
  .asset-tag {
    font-size: 0.8rem;
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .bubble-foot {
    flex-wrap: wrap;
  }

  .messenger {
    display: grid;
    grid-template-columns: clamp(16.5rem, 25%, 21rem) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    flex: 1;
    min-width: 0;
    border: 1px solid var(--line);
    border-radius: 1.2rem;
    overflow: hidden;
    background: var(--panel);
  }
  .room-sidebar {
    display: flex;
    flex-direction: column;
    padding: clamp(0.6rem, 1.4vw, 1.1rem);
    min-width: 0;
    min-height: 0;
    overflow-wrap: anywhere;
    border-inline-end: 1px solid var(--line);
  }
  .room-sidebar > * {
    flex-shrink: 0;
  }
  .room-sidebar > .directory-content {
    flex: 1;
  }
  .room-sidebar h2 {
    font-size: 1.1rem;
  }
  .room-sidebar h3 {
    font-size: 0.85rem;
    margin: 0.8rem 0 0.6rem;
    color: var(--quiet);
  }
  li,
  .room-heading,
  .compose-line,
  .bubble-foot,
  .reply-preview {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }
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
  .room-icon {
    background: var(--accent);
    color: var(--bg);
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
    flex-shrink: 0;
    padding: 0.75rem 1rem;
    background: var(--panel);
  }
  .room-heading {
    border-bottom: 1px solid var(--line);
  }
  .room-heading > div {
    min-width: 0;
    overflow-wrap: anywhere;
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
    min-height: 2.25rem;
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
  @media (max-height: 480px) {
    .panel-choices {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    .room-sidebar {
      padding-block: 0.2rem;
    }
    .room-sidebar h2 {
      margin: 0;
    }
    .panel-choices button {
      padding: 0.25rem;
    }
    .panel-choices {
      padding: 0.25rem 0;
    }
  }
  @media (max-width: 700px), (max-height: 480px) {
    .messenger {
      display: flex;
      flex-direction: column;
      border-radius: 0.75rem;
    }
    .room-sidebar {
      display: none;
      flex: 1;
      border: 0;
    }
    .room-sidebar.expanded {
      display: flex;
    }
    .room-sidebar.expanded + .conversation {
      display: none;
    }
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
      max-width: 100%;
    }
    .room-icon {
      display: none;
    }
    .room-heading button {
      font-size: 0.88rem;
      padding: 0.45rem;
    }
    .conversation-feed {
      padding: 0.45rem;
    }
    .compose-line,
    .room-heading {
      gap: 0.35rem;
    }
  }
</style>
