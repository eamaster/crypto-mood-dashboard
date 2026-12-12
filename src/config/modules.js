// Paths, titles and discovery copy live together. A nav label also pins a tool to the header.
export const modules = {
  "technical-analysis": {
    title: "Technical analysis",
    detail: "Indicators, patterns and consensus",
    group: "Market research",
    nav: "Technical Analysis",
  },
  portfolio: {
    title: "Portfolio tracker",
    detail: "Paper orders, allocation and trade history",
    group: "Trading workspace",
    nav: "Portfolio",
  },
  wallet: {
    title: "Paper wallet",
    detail: "Virtual cash, holdings and cash movements",
    group: "Trading workspace",
    nav: "Wallet",
  },
  alerts: {
    title: "Price alerts",
    detail: "Price and RSI thresholds",
    group: "Trading workspace",
    nav: "Alerts",
  },
  chat: {
    title: "Trading conversations",
    detail: "Discuss assets on the Market floor or message a member",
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
export const navigation = [
  ["Dashboard", "/"],
  ...Object.entries(modules)
    .filter(([, m]) => m.nav)
    .map(([slug, m]) => [m.nav, "/" + slug]),
  ["Modules", "/modules"],
];
