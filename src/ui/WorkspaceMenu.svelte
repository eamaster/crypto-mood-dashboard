<script>
  import { afterNavigate } from "$app/navigation";
  import { navigation, extraTools } from "../config/modules";
  import { accountHref, workspaceHref } from "../lib/config";
  import { guest } from "./state";
  import AssetField from "./AssetField.svelte";
  import ProjectSupport from "./ProjectSupport.svelte";

  export let currentPath;
  let drawer;
  let open = false;
  const sections = [
    { title: "Workspace", links: navigation },
    { title: "More tools", links: extraTools },
  ];
  // Each outline fits the same 24-unit view box. New catalog entries get a grid.
  const icons = {
    "/": "M3 3h7v9H3zM14 3h7v5h-7zM3 16h7v5H3zM14 12h7v9h-7z",
    "/technical-analysis":
      "M5 4v3m0 9v4M3 7h4v9H3zM12 2v3m0 7v6M10 5h4v7h-4zM19 7v4m0 7v4M17 11h4v7h-4z",
    "/portfolio": "M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8z",
    "/wallet":
      "M20 8V6H5a2 2 0 0 1 0-4h13v4M3 4v15a2 2 0 0 0 2 2h15v-5M22 10h-6a3 3 0 0 0 0 6h6zM16 13h.1",
    "/alerts":
      "M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M10 20q2 3 4 0M12 2v1",
    "/chat": "M4 17a9 9 0 1 1 4 3l-6 2zM8 11h.1M12 11h.1M16 11h.1",
    "/modules": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    "/price-fetcher": "M3 3h9l9 9-9 9-9-9zM8 8h.1",
    "/price-chart": "M3 3v18h18M6 15l5-6 4 3 6-8",
    "/coin-news":
      "M3 3h14v16a2 2 0 0 0 4 0V8h-4M19 21H5a2 2 0 0 1-2-2zM7 8h6M7 12h6M7 16h3",
    "/sentiment-analyzer":
      "M3 17a10 10 0 1 1 18 0M12 14l5-6M6 12h.1M12 7h.1M10 18h4",
    "/mood-impact-chart": "M2 12h5l3-9 4 18 3-9h5",
  };
  function show() {
    drawer.showModal();
    open = true;
    drawer.querySelector("nav").scrollTop = 0;
  }
  function close() {
    drawer?.close();
  }
  afterNavigate(close);
</script>

<button
  class="menu-toggle"
  aria-label="Menu"
  aria-controls="workspace-menu"
  aria-haspopup="dialog"
  aria-expanded={open}
  on:click={show}
>
  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
    <path d="M3 5h18M3 12h18M3 19h12" />
  </svg>
  <span>Menu</span>
</button>

<dialog
  bind:this={drawer}
  id="workspace-menu"
  aria-label="Workspace menu"
  on:close={() => (open = false)}
  on:pointerdown|self={close}
>
  <div class="sheet">
    <div class="top">
      <strong>Menu</strong>
      <ProjectSupport compact />
      <button aria-label="Close menu" on:click={close}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
          <path d="M5 5l14 14M5 19L19 5" />
        </svg>
      </button>
    </div>
    <nav aria-label="All tools">
      <a
        class="identity"
        href={accountHref}
        on:click={close}
        aria-current={currentPath === "/account" ? "page" : undefined}
      >
        <span class="avatar">
          <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24">
            <circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" />
          </svg>
        </span>
        <span>
          <b>{$guest?.username || ($guest ? "Guest account" : "Sign in")}</b>
          <small
            >{$guest
              ? $guest.availablePoints +
                " pts available · " +
                $guest.points +
                " lifetime"
              : "Access your practice account"}</small
          >
        </span>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24"
          ><path d="m9 6 6 6-6 6" /></svg
        >
      </a>
      {#each sections as section}
        <h2>{section.title}</h2>
        {#each section.links as [label, path]}
          <a
            href={workspaceHref(path)}
            on:click={close}
            aria-current={currentPath === path ? "page" : undefined}
          >
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24">
              <path d={icons[path] ?? icons["/modules"]} />
            </svg>
            {label}
            {#if currentPath === path}<span class="marker"></span>{/if}
          </a>
        {/each}
      {/each}
      <div class="asset"><AssetField /></div>
    </nav>
  </div>
</dialog>

<style>
  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .menu-toggle,
  .top button {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    min-height: 44px;
    min-width: 44px;
    gap: 0.4rem;
    padding: 0.52rem;
  }
  .menu-toggle svg {
    color: var(--accent);
  }
  .menu-toggle span {
    display: none;
  }
  @media (min-width: 24rem) and (max-width: 78rem) {
    .menu-toggle span {
      display: inline;
    }
  }
  dialog {
    width: min(23rem, 94vw);
    max-width: 100%;
    height: 100dvh;
    max-height: 100%;
    overflow: hidden;
    padding: 0;
    margin: 0 0 0 auto;
    background: var(--panel);
    color: var(--ink);
    border: 0;
    border-left: 1px solid var(--line);
    box-shadow: -1rem 0 4rem #0003;
  }
  dialog::backdrop {
    background: rgb(4 11 21 / 0.56);
    backdrop-filter: blur(3px);
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: enter 0.2s ease-out;
    }
    @keyframes enter {
      from {
        transform: translateX(100%);
      }
    }
  }
  .sheet {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .top strong {
    margin-inline-end: auto;
  }
  .top {
    gap: .5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: max(0.75rem, env(safe-area-inset-top)) 1.15rem 0.75rem;
    border-bottom: 1px solid var(--line);
    font-size: 1.3rem;
  }
  nav {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 1rem 1rem max(1rem, env(safe-area-inset-bottom));
  }
  nav h2 {
    color: var(--quiet);
    font-size: 0.74rem;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    margin: 1.15rem 0.8rem 0.4rem;
  }
  nav a {
    display: flex;
    align-items: center;
    min-height: 46px;
    gap: 0.85rem;
    padding: 0.65rem 0.85rem;
    border-radius: 0.75rem;
    font-weight: 550;
    font-size: 0.97rem;
    color: var(--ink);
    text-decoration: none;
    margin-block: 0.12rem;
  }
  nav a svg {
    color: var(--quiet);
  }
  nav a[aria-current] svg,
  .avatar svg {
    color: var(--accent);
  }
  nav a:hover {
    background: color-mix(in srgb, var(--accent) 8%, var(--panel));
  }
  nav .identity {
    border: 1px solid var(--line);
    background: var(--bg);
    padding: 0.85rem 0.7rem;
  }
  .identity span {
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .identity small {
    display: block;
    color: var(--quiet);
    margin-top: 0.15rem;
    font-weight: 400;
  }
  .identity > svg,
  .marker {
    margin-left: auto;
  }
  .avatar {
    display: grid;
    place-items: center;
    flex: 0 0 2.6rem;
    height: 2.6rem;
    border-radius: 50%;
    background: color-mix(in srgb, var(--accent) 13%, var(--bg));
  }
  .marker {
    width: 0.46rem;
    height: 0.46rem;
    background: var(--accent);
    border-radius: 50%;
  }
  .asset {
    margin: 0.9rem 0.25rem;
    color: var(--quiet);
    font-size: 0.9rem;
  }
</style>
