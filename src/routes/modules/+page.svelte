<script>
  import { workspaceHref } from "../../lib/config";
  import { modules } from "../../config/modules";
  const entries = Object.entries(modules);
  const groups = [...new Set(entries.map(([, m]) => m.group))];
</script>

<h1>Modules</h1>
{#each groups as group}
  <section>
    <h2>{group}</h2>
    <div class="module-grid">
      {#each entries.filter(([, m]) => m.group === group) as [slug, m]}
        <a class="surface" href={workspaceHref("/" + slug)}
          ><strong>{m.title}</strong><span aria-hidden="true">↗</span>
          <p>{m.detail}</p></a
        >
      {/each}
    </div>
  </section>
{/each}

<style>
  section {
    margin-block: 1.6rem;
  }
  .module-grid a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-content: start;
    gap: 0.35rem 0.6rem;
    color: var(--ink);
  }
  .module-grid a:hover {
    border-color: var(--accent);
  }
  strong {
    font-size: 1.1rem;
  }
  span {
    color: var(--accent);
  }
  p {
    grid-column: 1/-1;
    color: var(--quiet);
    margin: 0;
  }
</style>
