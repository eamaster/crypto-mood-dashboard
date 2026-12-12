<script>
  import { onMount } from "svelte";
  import { api } from "./state";
  let supported = false,
    active = false,
    busy = false,
    message = "",
    key = null,
    registration;
  const configure = (action, sub) =>
    api("/api/chat/notifications", { action, endpoint: sub?.endpoint });
  async function inspect() {
    registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active)
      throw new Error(
        "Reload after the app finishes installing, then try again.",
      );
    const sub = await registration.pushManager.getSubscription();
    const status = await configure("status", sub);
    active = status.active;
    key = status.key;
    return sub;
  }
  onMount(() => {
    supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    if (supported) inspect().catch((e) => (message = e.message));
  });
  async function toggle() {
    if (busy) return;
    busy = true;
    message = "";
    try {
      if (!active && (await Notification.requestPermission()) !== "granted")
        throw new Error(
          "Allow notifications in your browser settings to enable chat alerts.",
        );
      let sub = await inspect();
      if (active) {
        await configure("off", sub);
        active = false;
        if (sub) await sub.unsubscribe();
      } else {
        if (!key) throw new Error("Chat push is unavailable.");
        const bytes = Uint8Array.from(
          atob(key.replace(/-/g, "+").replace(/_/g, "/")),
          (c) => c.charCodeAt(0),
        );
        sub ||= await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes,
        });
        active = (await configure("on", sub)).active;
      }
    } catch (e) {
      message = e.message;
    } finally {
      busy = false;
    }
  }
</script>

{#if supported}<button on:click={toggle} disabled={busy} aria-pressed={active}
    >{active
      ? "Turn off chat notifications"
      : "Enable chat notifications"}</button
  >
{:else}<small
    >Chat push requires a browser or installed app with Web Push support.</small
  >{/if}
{#if message}<small role="status">{message}</small>{/if}
