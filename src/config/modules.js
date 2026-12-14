// Paths, titles and discovery copy live together. A nav label also pins a tool to the header.
export const modules = {
  "technical-analysis": {
    title: "Technical analysis",
    detail: "Indicators, patterns and consensus",
    group: "Market research",
    nav: "Technical Analysis",
  },
  portfolio: {
    requiresSession: true,
    title: "Portfolio tracker",
    detail: "Exchange virtual USDT and crypto, track allocation and review fills",
    group: "Trading workspace",
    nav: "Portfolio",
  },
  wallet: {
    requiresSession: true,
    title: "Paper wallet",
    detail: "Virtual cash, holdings and cash movements",
    group: "Trading workspace",
    nav: "Wallet",
  },
  alerts: {
    requiresSession: true,
    title: "Price alerts",
    detail: "Price and RSI thresholds",
    group: "Trading workspace",
    nav: "Alerts",
  },
  chat: {
    requiresSession: true,
    title: "Trading conversations",
    detail: "Market floor, groups, broadcast channels, coin news and direct messages",
    group: "Trading workspace",
    nav: "Chat",
  },
  "price-fetcher": {
    title: "Price fetcher",
    detail: "Exchange quotes and daily change",
    group: "Market research",
  },
  "price-chart": {
    title: "Price chart",
    detail: "Historical closing prices",
    group: "Market research",
  },
  "coin-news": {
    title: "Coin news",
    detail: "Latest headlines by asset",
    group: "News and sentiment",
  },
  "sentiment-analyzer": {
    title: "Sentiment analyzer",
    detail: "Score your headlines or analyze the latest coin news",
    group: "News and sentiment",
  },
  "mood-impact-chart": {
    title: "Mood impact chart",
    detail: "Compare news sentiment and prices",
    group: "News and sentiment",
  },
};
export const extraTools = Object.entries(modules)
  .filter(([, m]) => !m.nav)
  .map(([slug, m]) => [m.title, "/" + slug]);

export const navigation = [
  ["Dashboard", "/"],
  ...Object.entries(modules)
    .filter(([, m]) => m.nav)
    .map(([slug, m]) => [m.nav, "/" + slug]),
  ["Modules", "/modules"],
];
