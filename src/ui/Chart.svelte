<script>
  import { onMount } from "svelte";
  import Chart from "chart.js/auto";
  export let data;
  export let sentiment = true;
  export let allocation = false;
  export let technical = false;
  let view = "price",
    canvas,
    chart,
    mounted = false,
    themeVersion = 0;
  const views = {
    price: "Price",
    trend: "Moving averages",
    range: "Volatility bands",
    rsi: "RSI (14)",
  };
  const formatDate = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const lines = {
    close: ["Close", "--accent"],
    rsi: ["Wilder RSI (14)", "--violet"],
    sma20: ["SMA 20", "--amber"],
    sma50: ["SMA 50", "--violet"],
    upper: ["Upper band", "--violet"],
    lower: ["Lower band", "--blue"],
  };
  function draw(value, selected, includeMood) {
    const style = getComputedStyle(canvas);
    const color = (key) => style.getPropertyValue(key).trim();
    const ink = color("--quiet"),
      grid = color("--line");
    const candles = value.candles ?? [];
    const showMood =
      includeMood &&
      selected === "price" &&
      candles.some((c) => Number.isFinite(c.sentiment));
    const keys =
      selected === "trend"
        ? ["close", "sma20", "sma50"]
        : selected === "range"
          ? ["close", "upper", "lower"]
          : selected === "rsi"
            ? ["rsi"]
            : ["close"];
    const datasets = keys.map((key) => ({
      label: lines[key][0],
      data: candles.map((c) => c[key] ?? null),
      borderColor: color(lines[key][1]),
      backgroundColor: color(lines[key][1]),
      pointRadius: 0,
      borderWidth: key === "close" ? 2.5 : 1.5,
      yAxisID: "price",
    }));
    if (showMood)
      datasets.push({
        label: "Headline score",
        data: candles.map((c) => c.sentiment ?? null),
        yAxisID: "mood",
        showLine: false,
        pointRadius: 4,
        backgroundColor: color("--amber"),
      });
    const config = {
      type: allocation ? "doughnut" : "line",
      data: allocation
        ? {
            labels: value.map((v) => v.label),
            datasets: [
              {
                data: value.map((v) => v.amount),
                backgroundColor: [
                  "--accent",
                  "--blue",
                  "--amber",
                  "--violet",
                  "--negative",
                ].map(color),
              },
            ],
          }
        : { labels: candles.map((c) => formatDate.format(c.time)), datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: ink, usePointStyle: true, boxWidth: 12 } },
        },
        scales: allocation
          ? {}
          : {
              x: {
                ticks: { color: ink, maxTicksLimit: 6, maxRotation: 0, autoSkipPadding: 12 },
                grid: { display: false },
              },
              price: {
                position: "left",
                ...(selected === "rsi" ? { min: 0, max: 100 } : {}),
                ticks: { color: ink },
                grid: { color: grid },
              },
              ...(showMood
                ? {
                    mood: {
                      min: -5,
                      max: 5,
                      position: "right",
                      ticks: { color: ink },
                      grid: { display: false },
                    },
                  }
                : {}),
            },
      },
    };
    if (chart) {
      chart.data = config.data;
      chart.options = config.options;
      chart.update("none");
    } else chart = new Chart(canvas, config);
  }
  $: if (mounted && data && themeVersion >= 0) draw(data, view, sentiment);
  onMount(() => {
    view = technical ? "trend" : "price";
    mounted = true;
    const observer = new MutationObserver(() => themeVersion++);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      mounted = false;
      observer.disconnect();
      chart?.destroy();
    };
  });
</script>

{#if !allocation}<div
    class="segments plot-controls"
    aria-label="Chart overlays"
  >
    {#each Object.entries(views) as [key, label]}<button
        aria-pressed={view === key}
        on:click={() => (view = key)}>{label}</button
      >{/each}
  </div>{/if}
<div
  class="plot"
  role="img"
  aria-label={allocation ? "Asset allocation" : views[view] + " chart in UTC"}
>
  <canvas bind:this={canvas}></canvas>
</div>
{#if !allocation && sentiment && view === "price" && !data.candles.some( (c) => Number.isFinite(c.sentiment) )}
  <small
    >Headline scores appear when a story falls within a displayed candle.</small
  >
{/if}
