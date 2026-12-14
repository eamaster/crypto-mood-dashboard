<script>
  import { SUPPORTED_COINS, frames } from "../config/constants";
  import { marketHref } from "../lib/config";
  import { priceLabel, timeLabel } from "./market-display";

  export let snapshot;
  export let expired;
  const reasons = {
    stale: [
      "Data expired",
      "A fresh quote and a completed candle are needed. Check again after the next update.",
    ],
    incomplete: [
      "Missing levels",
      "The data doesn’t establish a usable price range yet.",
    ],
    extended: ["Outside range"],
    mixed: [
      "Mixed evidence",
      "The signals have no clear direction. Wait for the trend and a second signal to agree.",
    ],
    trend: [
      "Trend conflict",
      "The moving averages don’t support the consensus yet.",
    ],
    conflict: [
      "Mixed outlook",
      "AI and news disagree. Look for confirmation from momentum or a current pattern.",
    ],
    pattern: [
      "Pattern conflict",
      "The latest candle points against the trend.",
    ],
    momentum: [
      "RSI conflict",
      "RSI or the latest price move runs against the setup.",
    ],
    cross: [
      "Price not confirmed",
      "The latest close and quote haven’t both confirmed the trend.",
    ],
    unconfirmed: [
      "Trend alone",
      "The trend still needs confirmation from momentum, a pattern, news or AI.",
    ],
  };
  const list = new Intl.ListFormat("en");
  $: symbol = SUPPORTED_COINS[snapshot.coin].symbol;
  $: plan =
    !expired && snapshot.plan
      ? snapshot.plan
      : { action: "WAIT", reason: "stale" };
  $: buy = plan.action === "BUY";
  $: wait = plan.action === "WAIT";
  $: trend = snapshot.signal.votes.trend;
  $: watch = plan.watch;
  $: quote = snapshot.price.price;
  $: last = snapshot.candles.at(-1).close;
  $: next = plan.nextClose && new Date(plan.nextClose);
  const evidence = {
    momentum: "RSI momentum",
    ai: "AI",
    pattern: "the candle pattern",
    news: "headline tone",
  };
  $: supporting = plan.supportVotes?.map((key) => evidence[key]) ?? [];
  $: position = Math.max(
    0,
    Math.min(100, (100 * (quote - plan.floor)) / (plan.ceiling - plan.floor)),
  );
</script>

<section
  id="signal"
  class="surface decision"
  data-action={plan.action}
  aria-label="Paper trading signal"
>
  <div class="section-title">
    <h2>Trading signal</h2>
    <small>{symbol} · {frames[snapshot.frame].minutes} min</small>
  </div>
  <div class="verdict" role="status">
    <div class="outcome">
      <strong>{wait ? "Wait" : buy ? "Buy setup" : "Sell setup"}</strong>
      {#if wait}<span>{reasons[plan.reason]?.[0]}</span>{/if}
    </div>
    {#if wait}
      <p>
        {#if plan.reason === "extended"}
          {#if last >= plan.ceiling || last <= plan.floor}The last close ({priceLabel(
              last,
            )}) reached the {last >= plan.ceiling ? "upper" : "lower"} edge of the
            range.{:else}The quote ({priceLabel(quote)}) is {quote <= plan.floor
              ? "at or below the lower"
              : "at or above the upper"} limit ({priceLabel(
              quote <= plan.floor ? plan.floor : plan.ceiling,
            )}).{/if}
          Wait for both the price and a close inside the range.
        {:else}{reasons[plan.reason]?.[1]}{/if}
      </p>
    {:else}
      <p>
        The quote and last close are {buy ? "above" : "below"}
        {priceLabel(plan.pivot)}, the 20-candle average. The trend is backed by {list.format(
          supporting,
        )}.
        {#if snapshot.signal.votes.ai * trend < 0}The AI vote goes against this
          setup.{/if}
        {#if !buy}Only sell coins you hold.{/if}
      </p>
    {/if}
  </div>
  {#if watch}
    <div class="next">
      <b
        >Next close · <time datetime={next.toISOString()}
          >{timeLabel(next)}</time
        ></b
      >
      <p>
        {#if !wait}
          Recheck if {symbol} moves {buy ? "below" : "above"}
          {priceLabel(plan.pivot)} or reaches {priceLabel(
            buy ? plan.ceiling : plan.floor,
          )}.
        {:else if !trend || plan.reason === "mixed"}
          Watch {priceLabel(plan.pivot)}. A close above it favors a buy in an
          uptrend, below it an exit in a downtrend.
        {:else}
          Watch for a close between <b
            >{priceLabel(trend > 0 ? plan.pivot : plan.floor)}</b
          >
          and <b>{priceLabel(trend > 0 ? plan.ceiling : plan.pivot)}</b> with a
          matching {trend > 0 ? "buy" : "sell"} signal.
        {/if}
      </p>
    </div>
    <div class="range">
      <div class="track"><span style:left={position + "%"}></span></div>
      <div class="bounds">
        <small>{priceLabel(plan.floor)}</small><small>Price range</small><small
          >{priceLabel(plan.ceiling)}</small
        >
      </div>
    </div>
    <div class="actions">
      {#if !wait}<a
          class="primary"
          href={marketHref("/portfolio", snapshot, {
            side: plan.action.toLowerCase(),
          })}>Review {symbol} {buy ? "buy" : "sell"} →</a
        >{/if}
      <a
        href={marketHref("/alerts", snapshot, {
          op: watch.op,
          target: watch.price,
        })}
        >Set alert {watch.op === ">" ? "above" : "below"}
        {priceLabel(watch.price)}</a
      >
    </div>
  {/if}
  {#if plan.reason !== "stale"}
    <details>
      <summary
        >{snapshot.ai
          ? "AI outlook · " + snapshot.ai.sentiment.toLowerCase()
          : "How this signal works"}</summary
      >
      {#if snapshot.ai}
        <p>{snapshot.ai.patternOutlook}</p>
        <b>What the market data shows</b>
        <ul>
          {#each snapshot.ai.rationale as reason}<li>{reason}</li>{/each}
        </ul>
        <p>{snapshot.ai.riskWarning}</p>
      {:else}
        <p>AI is unavailable. The signal uses the available market data.</p>
      {/if}
      <small
        >The trend needs a matching consensus and a second signal. In the middle
        RSI range, momentum requires the latest close to rise with RSI above 50
        or fall with RSI below 50. If news and AI disagree, momentum or a
        current pattern must support the trend. The range is where recent highs
        and lows overlap the volatility bands. Alerts use the latest quote and
        can fire before a candle closes.</small
      >
    </details>
  {/if}
  <small>Paper trading only. Timing is uncertain and prices can change.</small>
</section>

<style>
  .decision {
    scroll-margin-top: 10rem;
    --tone: var(--amber);
    border-top: 3px solid var(--tone);
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    overflow-wrap: anywhere;
  }
  .decision[data-action="BUY"] {
    --tone: var(--accent);
  }
  .decision[data-action="SELL"] {
    --tone: var(--negative);
  }
  .decision h2,
  .decision p,
  .decision .actions {
    margin: 0;
  }
  .decision p {
    font-size: 0.96rem;
    line-height: 1.5;
    margin-top: 0.3rem;
  }
  .verdict {
    background: color-mix(in srgb, var(--tone) 8%, var(--panel));
    border-radius: 0.8rem;
    padding: 0.9rem 1rem;
  }
  .outcome {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem 0.8rem;
  }
  .outcome span {
    font-weight: 600;
    color: var(--tone);
    font-size: 0.9rem;
  }
  .verdict strong {
    display: block;
    color: var(--tone);
    font-size: 1.85rem;
    line-height: 1.1;
    letter-spacing: -0.03em;
  }
  .next b {
    font-variant-numeric: tabular-nums;
  }
  .range {
    margin: 0.35rem 0.25rem 0;
  }
  .track {
    background: var(--line);
    height: 0.35rem;
    border-radius: 1rem;
    position: relative;
  }
  .track span {
    position: absolute;
    top: 50%;
    width: 0.95rem;
    height: 0.95rem;
    border: 2px solid var(--panel);
    border-radius: 50%;
    background: var(--tone);
    transform: translate(-50%, -50%);
  }
  .bounds {
    display: flex;
    justify-content: space-between;
    gap: 0.3rem;
    flex-wrap: wrap;
    margin-top: 0.5rem;
  }
  .decision .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }
  .decision .actions a {
    flex: 1 1 auto;
    min-height: 44px;
    text-align: center;
    align-content: center;
    font-size: 0.9rem;
  }
  details {
    border-top: 1px solid var(--line);
  }
  summary {
    cursor: pointer;
    color: var(--violet);
    font-weight: 650;
    padding: 0.7rem 0;
    min-height: 44px;
  }
  ul {
    padding-left: 1.15rem;
    font-size: 0.94rem;
  }
</style>
