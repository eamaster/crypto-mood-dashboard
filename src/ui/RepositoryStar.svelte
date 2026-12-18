<script>
  import { support } from "../config/support";

  export let explain = false;
</script>

<a
  href={support.repository}
  class:explained={explain}
  target="_blank"
  rel="noopener noreferrer"
  title={support.starTooltip}
>
  <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24">
    <path d="m12 2 3 6.4 7 1-5 5 .95 7-5.95-3.3-5.95 3.3.95-7-5-5 7-1Z" />
  </svg>
  <span>
    {support.starLabel}
    {#if explain}<small>{support.starHint}</small>{/if}
  </span>
  {#if explain}
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path d="M7 17 17 7M7 7h10v10" />
    </svg>
  {/if}
</a>

<style>
  a {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 0.6rem;
    padding: 0.55rem 0.9rem;
    min-block-size: 44px;
    font-size: 0.94rem;
    font-weight: 600;
    color: var(--ink);
    background: color-mix(in srgb, var(--amber) 7%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--amber) 48%, var(--line));
    border-radius: 0.72rem;
    text-decoration: none;
  }
  a.explained {
    display: flex;
    white-space: normal;
    text-align: start;
    line-height: 1.3;
    padding-inline: 0.72rem;
  }
  svg {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  svg:first-child {
    color: var(--amber);
  }
  small {
    display: block;
    margin-block-start: 0.2rem;
    font-size: 0.875rem;
    font-weight: 400;
    color: var(--quiet);
  }
  a:hover {
    border-color: var(--amber);
  }
  a:is(:hover, :focus-visible) svg:first-child {
    fill: var(--amber);
  }
  a:active {
    box-shadow: inset 0 0 0 2px var(--amber);
  }
</style>
