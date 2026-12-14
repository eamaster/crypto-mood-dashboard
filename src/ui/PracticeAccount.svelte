<script>
  import { onMount } from "svelte";
  import { api, loadGuest, money } from "./state";
  import { practice } from "../config/practice";
  import { SUPPORTED_COINS, settings } from "../config/constants";
  import ChatIdentity from "./ChatIdentity.svelte";
  import RuleEditor from "./RuleEditor.svelte";
  export let user;
  let data,
    profile,
    busy = false,
    issue = "",
    note = "";
  async function request(action = "", body) {
    if (busy) return;
    busy = true;
    issue = note = "";
    try {
      const result = await api("/api/guest/practice" + action, body);
      if (action === "/checkout") {
        location.assign(result.url);
        return;
      }
      data = result;
      if (action === "/redeem" || result.expires !== user.passExpires) await loadGuest();
      if (!profile || action === "/profile") profile = { ...data.profile };
      note =
        action === "/profile"
          ? "Private profile saved."
          : action === "/redeem"
            ? "Practice pass activated."
            : action === "/rule"
              ? "Rule updated."
              : "";
    } catch (e) {
      issue = e.message;
      if (action === "/rule" && e.status === 409) {
        data = await api("/api/guest/practice").catch(() => data);
      }
    } finally {
      busy = false;
    }
  }
  async function imageChange(e) {
    const file = e.currentTarget.files[0];
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      issue = "Choose a JPEG, PNG or WebP under 5 MB.";
      return;
    }
    busy = true;
    issue = "";
    try {
      const bitmap = await createImageBitmap(file),
        n = practice.avatarSize;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = n;
      const size = Math.min(bitmap.width, bitmap.height);
      canvas
        .getContext("2d")
        .drawImage(
          bitmap,
          (bitmap.width - size) / 2,
          (bitmap.height - size) / 2,
          size,
          size,
          0,
          0,
          n,
          n,
        );
      bitmap.close();
      profile.avatar = canvas.toDataURL("image/jpeg", 0.75).split(",")[1];
    } catch {
      issue = "Could not read that image.";
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    request();
  });
</script>

<header class="account-header">
  {#if profile?.avatar}<img
      alt="Your profile"
      src={"data:image/jpeg;base64," + profile.avatar}
    />{:else}<span class="initial"
      >{user.username.slice(0, 1).toUpperCase()}</span
    >{/if}
  <div>
    <h2>{user.username}</h2>
    <small>{user.rank} · {user.points} lifetime pts</small>
  </div>
</header>
{#if data}
  <div class="cards">
    <div class="stack">
      <section class="bot-card">
        <div class="bot-title">
          <h2>Paper trading bot</h2>
          <button disabled={busy} on:click={() => request()}
            >Refresh status</button
          >
        </div>
        <p>
          One simulated order, checked every five minutes. Review the draft
          before arming. The fill price can vary.
        </p>
        {#if data.rule}<p>
            Last rule · {data.rule.state} · {data.rule.side}
            {SUPPORTED_COINS[data.rule.coin].symbol} · {money(
              data.rule.cents / 100,
            )} at {data.rule.side === "buy" ? "or below" : "or above"}
            {money(data.rule.threshold)}
          </p>{/if}
        {#if data.rule?.state === "armed"}<button
            disabled={busy}
            on:click={() => request("/rule", { stop: true })}>Stop rule</button
          >
        {:else if user.passExpires > Date.now()}<RuleEditor
            {user}
            {busy}
            arm={(body) => request("/rule", body)}
          />{:else}<p>Activate a practice pass to set a rule.</p>{/if}
      </section>

      <section>
        <h2>Practice points</h2>
        <strong>{user.availablePoints} pts available</strong>
        <small>{user.points} earned · {user.spentPoints} redeemed · {user.streak} day streak</small>
        <p>
          Redeem {practice.passPoints} points for {practice.passDays} days of paper
          automation. Your lifetime rank is preserved.
        </p>
        <details>
          <summary>How points work</summary>
          <p>
            Daily check-in (UTC) +{settings.points.checkin}, first manual trade +{settings
              .points.firstTrade}, confirmed pattern +{settings.points.pattern},
            correct prediction +{settings.points.correct}, beating an opposing
            AI forecast +{settings.points.beatAI}, positive portfolio check-in +{settings
              .points.positiveROI}.
          </p>
        </details>
        {#if user.passExpires > Date.now()}<p>
            Pass active until {new Date(user.passExpires).toLocaleString()}.
          </p>
        {:else}<button
            disabled={busy || user.availablePoints < practice.passPoints}
            on:click={() => request("/redeem", {})}>Redeem practice pass</button
          >
          {#if data.checkoutPrice}<button
              disabled={busy}
              on:click={() => request("/checkout", {})}
              >Crypto.com sandbox checkout · {money(
                data.checkoutPrice / 100,
              )}</button
            >{/if}{/if}
      </section>
    </div>
    <div class="stack">
      <section>
        <h2>Private profile</h2>
        <p>
          Optional account details are self-reported. Only you can see them.
        </p>
        <form on:submit|preventDefault={() => request("/profile", profile)}>
          <label
            >Full name<input
              bind:value={profile.name}
              maxlength={practice.nameLength}
              autocomplete="name"
            /></label
          >
          <label
            >Country of residence (two-letter code)<input
              bind:value={profile.country}
              on:input={(e) =>
                (profile.country = e.currentTarget.value.toUpperCase())}
              maxlength="2"
              pattern={"[A-Za-z]{2}"}
              autocomplete="country"
              placeholder="e.g. MY"
            /></label
          >
          <label
            >Profile photo<input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              on:change={imageChange}
            /></label
          >
          {#if profile.avatar}<button
              type="button"
              on:click={() => (profile.avatar = "")}>Remove photo</button
            >{/if}
          <button disabled={busy}>Save profile</button>
        </form>
      </section>
      <section>
        <h2>Public identity</h2>
        <ChatIdentity />
      </section>
    </div>
  </div>
{/if}
{#if issue || note}<p role="status">{issue || note}</p>{/if}
{#if issue && !data}<button on:click={() => request()}>Retry</button>{/if}

<style>
  .account-header {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin: 1rem 0 1.5rem;
  }
  .account-header h2 {
    margin: 0;
  }
  img,
  .initial {
    width: 4rem;
    height: 4rem;
    border-radius: 50%;
  }
  .initial {
    display: grid;
    place-items: center;
    background: var(--accent);
    color: var(--bg);
    font-size: 1.7rem;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
    gap: 1rem;
  }
  .stack {
    display: grid;
    min-width: 0;
    align-content: start;
    gap: 1rem;
  }
  .bot-title {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
  }
  .bot-title h2 {
    margin: 0;
  }
  section p {
    color: var(--quiet);
    font-size: 0.92rem;
  }
  .bot-card {
    border-top: 3px solid var(--accent);
  }
  section {
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: 0.8rem;
    min-width: 0;
  }
  section h2 {
    margin-top: 0;
  }
  form,
  label {
    display: grid;
    gap: 0.4rem;
  }
  form {
    gap: 0.8rem;
  }
  input {
    min-width: 0;
    width: 100%;
  }
  button {
    min-height: 44px;
  }
  details {
    margin: 0.7rem 0;
  }
</style>
