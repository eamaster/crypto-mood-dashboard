<script>
  import { base } from "$app/paths";
  const modules = [
    [
      "technical-analysis",
      "Technical analysis",
      "Indicators, patterns and consensus",
    ],
    [
      "portfolio",
      "Portfolio tracker",
      "Paper orders, allocation and trade history",
    ],
    ["alerts", "Price alerts", "Price and RSI thresholds"],
    ["price-fetcher", "Price fetcher", "Exchange quotes and daily change"],
    ["coin-news", "Coin news", "Latest headlines by asset"],
    ["price-chart", "Price chart", "Historical closing prices"],
    ["sentiment-analyzer", "Sentiment analyzer", "Analyze your own headlines"],
    [
      "mood-impact-chart",
      "Mood impact chart",
      "Compare news sentiment and prices",
    ],
  ];
</script>

<small>WORKSPACE</small>
<h1>Modules</h1>
<div class="module-grid">
  {#each modules as [path, title, detail]}<a
      class="surface"
      href={base + "/" + path}
      ><h2>{title} ↗</h2>
      <p>{detail}</p></a
    >{/each}
</div>
