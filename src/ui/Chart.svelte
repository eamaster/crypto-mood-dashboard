<script>
  import { onMount } from "svelte";
  import Chart from "chart.js/auto";
  export let data;
  export let sentiment = true;
  export let allocation = false;
  let canvas, chart;
  function draw(value) {
    if (!canvas || !value) return;
    chart?.destroy();
    const color = getComputedStyle(canvas).getPropertyValue("--ink").trim();
    const candles = value.candles || [];
    const dataset = allocation
      ? {
          labels: value.map((v) => v.label),
          datasets: [
            {
              data: value.map((v) => v.amount),
              backgroundColor: [
                "#4ba99d",
                "#678ed3",
                "#c09052",
                "#a989af",
                "#708e56",
                "#9f745d",
              ],
            },
          ],
        }
      : {
          labels: candles.map((c) =>
            new Date(c.time).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "UTC",
            }),
          ),
          datasets: [
            {
              label: "Closing price",
              data: candles.map((c) => c.close),
              borderColor: "#43bfa9",
              pointRadius: 0,
              borderWidth: 2,
              yAxisID: "price",
            },
            {
              label: "Headline sentiment",
              showLine: false,
              data: candles.map((c) => c.sentiment ?? null),
              pointRadius: 5,
              backgroundColor: "#df995b",
              yAxisID: "mood",
            },
          ],
        };
    if (!allocation && !sentiment) dataset.datasets.pop();
    chart = new Chart(canvas, {
      type: allocation ? "doughnut" : "line",
      data: dataset,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { labels: { color } } },
        scales: allocation
          ? {}
          : {
              x: {
                ticks: { color, maxTicksLimit: 6 },
                grid: { display: false },
              },
              price: { ticks: { color }, position: "left" },
              mood: {
                display: sentiment,
                min: -5,
                max: 5,
                position: "right",
                ticks: { color },
                grid: { display: false },
              },
            },
      },
    });
  }
  $: draw(data);
  onMount(() => {
    draw(data);
    const observer = new MutationObserver(() => draw(data));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => {
      observer.disconnect();
      chart?.destroy();
    };
  });
</script>

<div class="plot">
  <canvas
    bind:this={canvas}
    aria-label={allocation
      ? "Portfolio allocation"
      : "Closing prices and latest news sentiment"}
  ></canvas>
</div>
