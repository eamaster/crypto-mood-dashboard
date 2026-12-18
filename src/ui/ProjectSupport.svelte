<script>
  import { support } from "../config/support";
  import RepositoryStar from "./RepositoryStar.svelte";

  export let compact = false;
  const id = compact ? "menu-support" : "footer-support";
  let panel;
  let online;
  let visible = false;

  function show(node) {
    node.showModal();
  }
</script>

<svelte:window bind:online />

<div class:project-actions={!compact}>
  <button
    type="button"
    class="support-trigger"
    class:compact
    aria-haspopup="dialog"
    title={compact ? support.label : undefined}
    on:click={() => (visible = true)}
  >
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20.4 5.4a5.5 5.5 0 0 0-7.8 0l-.6.6-.6-.6a5.5 5.5 0 0 0-7.8 7.8L12 21.4l8.4-8.2a5.5 5.5 0 0 0 0-7.8Z"
      />
    </svg>
    {compact ? support.shortLabel : support.label}
  </button>
  {#if !compact && online}<RepositoryStar />{/if}
</div>

{#if visible}
  <dialog
    bind:this={panel}
    use:show
    aria-labelledby={id}
    aria-describedby={id + "-description"}
    on:close={() => (visible = false)}
    on:pointerdown|self={() => panel.close()}
  >
    <div class="content">
      <div class="heading">
        <h2 {id}>{support.title}</h2>
        <button
          type="button"
          aria-label={support.close}
          on:click={() => panel.close()}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 5 14 14M19 5 5 19" />
          </svg>
        </button>
      </div>
      <p id={id + "-description"}>{support.description}</p>
      {#if online}<RepositoryStar explain />{/if}
      <p class="detail">{support.terms}</p>
      <p class="payment" role="status" id={id + "-payment"}>
        {!online
          ? support.offline
          : support.url
            ? support.payment
            : support.unavailable}
      </p>
      <div class="choices">
        {#if online && support.url}
          <a
            href={support.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={id + "-payment"}
          >
            {support.label}
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 17 17 7M7 7h10v10" />
            </svg>
          </a>
        {/if}
        <button type="button" on:click={() => panel.close()}
          >{support.dismiss}</button
        >
      </div>
    </div>
  </dialog>
{/if}

<style>
  button,
  .choices a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-block-size: 44px;
    min-inline-size: 44px;
    padding: 0.55rem 0.9rem;
    gap: 0.5rem;
    line-height: 1.35;
    font-family: inherit;
    font-size: 0.94rem;
    font-weight: 600;
    color: var(--ink);
    background: var(--panel);
    border-radius: 0.72rem;
    border: 1px solid var(--line);
    cursor: pointer;
  }
  .project-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.65rem;
    margin-block-start: 1rem;
  }
  .support-trigger {
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, var(--panel));
    border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  }
  .support-trigger.compact {
    padding-inline: 0.68rem;
  }
  svg {
    flex: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    fill: none;
  }
  .support-trigger:hover svg {
    fill: currentColor;
  }
  dialog {
    inline-size: min(29rem, calc(100vw - 2rem));
    max-block-size: calc(100dvh - 2rem);
    overflow: auto;
    overscroll-behavior: contain;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 1.2rem;
    background: var(--panel);
    color: var(--ink);
    text-align: start;
    font-size: 1rem;
    font-weight: 400;
    box-shadow: 0 1rem 4rem #0004;
  }
  dialog::backdrop {
    background: rgb(4 11 21 / 62%);
  }
  .content {
    padding: clamp(1rem, 4vw, 1.6rem);
    border-block-start: 0.22rem solid var(--accent);
  }
  .heading,
  .choices {
    display: flex;
    align-items: start;
    gap: 0.75rem;
  }
  .heading {
    justify-content: space-between;
  }
  .heading h2 {
    margin: 0;
    font-size: clamp(1.23rem, 5vw, 1.65rem);
    line-height: 1.18;
    letter-spacing: -0.025em;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .heading button {
    padding: 0;
    flex: none;
  }
  .detail,
  .payment {
    font-size: 0.91rem;
    color: var(--quiet);
  }
  .payment {
    background: var(--bg);
    padding: 0.8rem 1rem;
    border-radius: 0.7rem;
    color: var(--ink);
    margin-block: 1.1rem;
  }
  .choices {
    flex-wrap: wrap;
  }
  .choices a {
    flex: 1 1 auto;
    color: var(--bg);
    background: var(--accent);
    border-color: transparent;
    white-space: normal;
    text-decoration: none;
  }
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .choices a:hover {
    background: color-mix(in srgb, var(--accent) 83%, var(--ink));
  }
  button:active,
  .choices a:active {
    box-shadow: inset 0 0 0 2px currentColor;
  }
  @media (max-height: 38rem) {
    .content {
      padding: 0.85rem;
      line-height: 1.34;
    }
    .content p {
      margin-block: 0.56rem;
    }
    .payment {
      padding: 0.65rem 0.75rem;
    }
  }
  @media (max-width: 26rem) {
    .project-actions > :global(*),
    .choices > * {
      width: 100%;
    }
  }
</style>
