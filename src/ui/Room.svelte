<script>
  import { onMount, tick } from "svelte";
  import { api } from "./state";
  import { community } from "../config/community";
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
        ? await api("/api/chat/send", { text: draft, key: pendingKey })
        : await api("/api/chat");
      if (!active || revision !== version) return;
      const follow =
        post ||
        !messages.length ||
        feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;
      messages = rows;
      error = "";
      if (post) {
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

<p>
  Everyone in the room can read these messages. Your name here is your anonymous
  trading alias.
</p>
<!-- Keyboard users can focus and scroll the message history. -->
<!-- svelte-ignore a11y-no-noninteractive-tabindex -->
<div
  class="room-feed"
  bind:this={feed}
  role="region"
  aria-label="Recent messages"
  tabindex="0"
>
  {#each messages as m (m.id)}
    <article class:mine={m.mine}>
      <small
        >{m.mine ? "You" : "Trader " + m.alias} ·
        <time datetime={new Date(m.created).toISOString()}
          >{new Date(m.created).toLocaleString()}</time
        ></small
      >
      <p dir="auto">{m.message}</p>
    </article>
  {:else}<p>{loading ? "Loading messages…" : "No messages yet."}</p>{/each}
</div>
<form class="community-form" on:submit|preventDefault={send}>
  <label
    >Message<textarea
      rows="3"
      bind:this={input}
      bind:value={draft}
      on:input={() => (pendingKey = "")}
      disabled={sending}
      maxlength={community.messageLimit}
      required
    ></textarea></label
  >
  <div class="room-tools">
    {#each ["👍", "🎉", "📈", "💬", "❤️"] as value}<button
        type="button"
        disabled={sending}
        aria-label={"Insert " + value}
        on:click={() => emoji(value)}>{value}</button
      >{/each}
  </div>
  <button class="primary" disabled={sending || !draft.trim()}
    >Send message</button
  >
</form>
<p role="status">{sendError || error}</p>
