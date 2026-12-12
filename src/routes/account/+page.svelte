<script>
  import PracticeAccount from "../../ui/PracticeAccount.svelte";
  import { page } from "$app/stores";
  import { api, guest, recovery, loadGuest } from "../../ui/state";
  import { community } from "../../config/community";
  let username = "",
    password = "",
    code = "",
    restoring = false,
    saveSelected = null,
    working = false,
    feedback = "";
  $: mode = restoring
    ? "restore"
    : $guest && (saveSelected ?? $page.url.searchParams.get("mode") === "save")
      ? "save"
      : "login";
  function switchMode() {
    restoring = !restoring;
    password = code = feedback = "";
  }
  async function submit(action) {
    if (working) return;
    working = true;
    feedback = "";
    try {
      const result = await api("/api/guest/" + action, {
        username,
        password,
        code: code.trim(),
      });
      recovery.set(result.recovery || "");
      username = password = code = "";
      restoring = false;
      saveSelected = null;
      if (action === "logout") guest.set(null);
      await loadGuest();
      if (action === "logout") feedback = "Signed out.";
    } catch (e) {
      feedback = e.message;
    } finally {
      working = false;
    }
  }
</script>

<svelte:head><title>Account · Crypto Mood</title></svelte:head>
<section class="surface community-panel" class:wide={!!$guest?.username}>
  {#if $guest?.username}
    <div class="page-heading">
      <h1>Account</h1>
      <button disabled={working} on:click={() => submit("logout")}
        >Sign out</button
      >
    </div>
    {#key $guest.memberId}<PracticeAccount user={$guest} />{/key}
  {:else}
    <h1>
      {restoring
        ? "Recover portfolio"
        : mode === "save"
          ? "Save my portfolio"
          : "Sign in"}
    </h1>
    {#if $guest && mode !== "save"}<p>
        Save your current guest recovery code before switching portfolios.
      </p>{/if}
    {#if mode === "login"}<p>
        Use your saved username and password on any device.
      </p>{/if}
    <form class="community-form" on:submit|preventDefault={() => submit(mode)}>
      {#if restoring}<label
          >Recovery code<input
            required
            bind:value={code}
            autocomplete="off"
          /></label
        >
      {:else}<label
          >Username<input
            required
            bind:value={username}
            pattern={community.usernamePattern}
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
          /></label
        >{/if}
      <label
        >{restoring ? "New password (saved accounts)" : "Password"}<input
          type="password"
          required={!restoring}
          bind:value={password}
          minlength={mode === "login" ? undefined : community.passwordMin}
          maxlength={community.passwordMax}
          autocomplete={mode === "login" ? "current-password" : "new-password"}
        /></label
      >
      {#if mode !== "login"}<small
          >Choose at least {community.passwordMin} characters. Keep your recovery
          code somewhere safe. Losing both your credentials and code can lock you
          out.</small
        >{/if}
      {#if restoring}<small
          >For a guest-only portfolio, leave the password empty.</small
        >{/if}
      <button class="primary" disabled={working}
        >{restoring
          ? "Recover portfolio"
          : mode === "save"
            ? "Save my portfolio"
            : "Sign in"}</button
      >
    </form>
    {#if $guest && !restoring}<button
        disabled={working}
        on:click={() => {
          saveSelected = mode !== "save";
          password = feedback = "";
        }}
        >{mode === "login"
          ? "Save this guest portfolio"
          : "Sign in to another portfolio"}</button
      >{/if}
    <button disabled={working} on:click={switchMode}
      >{restoring ? "Back" : "Use recovery code"}</button
    >
  {/if}
  {#if feedback}<p role="status">{feedback}</p>{/if}
</section>

<style>
  .community-panel.wide {
    max-width: 68rem;
  }
</style>
