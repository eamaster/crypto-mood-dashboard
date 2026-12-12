<script>
  import { onMount } from "svelte";
  import { api } from "./state";
  import { notificationTopics } from "../config/notifications";
  export let topic = "chat";
  $: label = topic === "alerts" ? "market alert" : "chat";
  let supported = false,
    active = false,
    busy = false,
    message = "",
    key = null,
    registration;
  const configure = (action, sub) =>
    api(notificationTopics[topic].route, {
      action,
      endpoint: sub?.endpoint,
      keys:
        topic === "alerts" && action === "on" ? sub?.toJSON().keys : undefined,
    });
  async function inspect() {
    registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active) {
      let timer;
      try {
        registration = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) => {
            timer = setTimeout(
              () =>
                reject(
                  new Error(
                    "Push setup is unavailable. Reconnect and try again.",
                  ),
                ),
              8000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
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
    if (supported) {
      busy = true;
      inspect()
        .catch((e) => (message = e.message))
        .finally(() => {
          busy = false;
        });
    }
  });
  async function toggle() {
    if (busy) return;
    busy = true;
    message = "";
    try {
      if (!active && (await Notification.requestPermission()) !== "granted")
        throw new Error(
          "Allow notifications in your browser settings to enable delivery on this device.",
        );
      const wasActive = active;
      let sub = await inspect();
      if (wasActive !== active) return;
      if (active) {
        await configure("off", sub);
        active = false;
        // The browser subscription can still serve another enabled topic.
      } else {
        if (!key) throw new Error("Push notifications are unavailable.");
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
      ? "Turn off " + label + " notifications"
      : "Enable " + label + " notifications"}</button
  >
{:else}<small
    >Notifications require a browser or installed app with Web Push support.</small
  >{/if}
{#if message}<small role="status">{message}</small>{/if}
