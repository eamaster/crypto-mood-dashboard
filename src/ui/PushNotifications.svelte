<script>
  import { onMount } from "svelte";
  import { api } from "./state";
  import { notificationTopics } from "../config/notifications";

  export let topic = "chat";
  $: label = topic === "alerts" ? "market alert" : "chat";
  let supported = false,
    active = false,
    registered = false,
    busy = false,
    denied = false,
    replace = false,
    testing = false,
    message = "",
    key,
    manager,
    subscription;

  const configure = (action) =>
    api(notificationTopics[topic].route, {
      action,
      endpoint: subscription?.endpoint,
      keys:
        action === "on" || action === "test"
          ? subscription?.toJSON().keys
          : undefined,
    });

  async function inspect() {
    if (busy || document.hidden) return;
    busy = true;
    let timer;
    try {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => {
          timer = setTimeout(
            () =>
              reject(new Error("Push setup timed out. Reconnect and retry.")),
            8000,
          );
        }),
      ]);
      manager = registration.pushManager;
      subscription = await manager.getSubscription();
      const status = await configure("status");
      if (!status.key) throw new Error("Push notifications are unavailable.");
      key = Uint8Array.from(
        atob(status.key.replace(/-/g, "+").replace(/_/g, "/")),
        (c) => c.charCodeAt(0),
      );
      const current = subscription?.options?.applicationServerKey;
      replace =
        !!subscription &&
        ((current && !sameKey(current, key)) ||
          (subscription.expirationTime != null &&
            subscription.expirationTime <= Date.now()));
      denied = Notification.permission === "denied";
      registered = status.registered;
      active =
        status.active && Notification.permission === "granted" && !replace;
      if (!testing) message = "";
    } catch (e) {
      key = null;
      active = false;
      message = e.message;
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }
  function sameKey(raw, expected) {
    const actual = new Uint8Array(raw);
    return (
      actual.length === expected.length &&
      actual.every((v, i) => v === expected[i])
    );
  }
  onMount(() => {
    supported =
      window.isSecureContext &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    if (!supported) return;
    function receipt(event) {
      if (
        testing &&
        event.data?.type === "push-test" &&
        event.data.topic === topic
      ) {
        testing = false;
        message = event.data.shown
          ? "Test notification received by this browser."
          : "Test received, but the browser blocked display. Check browser and system permissions.";
      }
    }
    navigator.serviceWorker.addEventListener("message", receipt);
    document.addEventListener("visibilitychange", inspect);
    inspect();
    return () => {
      document.removeEventListener("visibilitychange", inspect);
      navigator.serviceWorker.removeEventListener("message", receipt);
    };
  });
  async function change(action) {
    if (busy) return;
    busy = true;
    message = "";
    testing = action === "test";
    try {
      if (action === "on") {
        // Registration and the server key are ready before the user taps Enable.
        const permission =
          Notification.permission === "granted"
            ? "granted"
            : await Notification.requestPermission();
        denied = permission === "denied";
        if (permission !== "granted") {
          if (!denied) message = "Allow notifications to finish setup.";
          return;
        }
        if (replace && subscription) {
          await subscription.unsubscribe();
          subscription = null;
          replace = false;
        }
        subscription ||= await manager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
      }
      const result = await configure(action);
      if (action === "test") {
        if (testing && result.accepted)
          message =
            "Push service accepted the test. If it doesn’t appear, check system notifications and Do Not Disturb.";
      } else {
        active = registered = result.active;
        message = active
          ? "Enabled on this device. Send a test to check delivery."
          : "Off on this device.";
      }
    } catch (e) {
      testing = false;
      denied = Notification.permission === "denied";
      if (denied || [409, 410, 502].includes(e.status)) active = false;
      if ([410, 502].includes(e.status)) replace = true;
      if (e.status === 410) {
        registered = false;
        await subscription?.unsubscribe().catch(() => false);
        subscription = null;
      }
      message = e.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="push-controls">
  {#if !supported}
    <small
      >Web Push is unavailable here. On iPhone or iPad, add the full dashboard
      to your Home Screen and open it there.</small
    >
  {:else if !key}
    {#if !busy}<button on:click={inspect}>Retry notification setup</button
      >{:else}<small>Checking notification settings…</small>{/if}
  {:else}
    {#if denied}
      <small
        >Notifications are blocked. Allow them in site and system settings, then
        return here.</small
      >
      <button disabled={busy} on:click={inspect}>Check permission</button>
    {:else if active}
      <button class="primary" disabled={busy} on:click={() => change("test")}
        >Send test notification</button
      >
    {:else}
      <button class="primary" disabled={busy} on:click={() => change("on")}>
        {registered ? "Reconnect" : "Enable"}
        {label} notifications
      </button>
    {/if}
    {#if registered}
      <button disabled={busy} on:click={() => change("off")}
        >Turn off {label} notifications</button
      >
    {/if}
  {/if}
  {#if message}<small role="status">{message}</small>{/if}
</div>

<style>
  .push-controls {
    display: flex;
    gap: 0.6rem;
    flex-wrap: wrap;
    margin-top: 0.8rem;
  }
  .push-controls small {
    flex-basis: 100%;
    overflow-wrap: anywhere;
  }
  .push-controls button {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 44px;
    white-space: normal;
    line-height: 1.3;
  }
</style>
