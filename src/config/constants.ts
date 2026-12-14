export const SUPPORTED_COINS = {
  bitcoin: {
    id: "bitcoin",
    name: "Bitcoin",
    symbol: "BTC",
    coincap_id: "bitcoin",
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    symbol: "ETH",
    coincap_id: "ethereum",
  },
  litecoin: {
    id: "litecoin",
    name: "Litecoin",
    symbol: "LTC",
    coincap_id: "litecoin",
  },
  "bitcoin-cash": {
    id: "bitcoin-cash",
    name: "Bitcoin Cash",
    symbol: "BCH",
    coincap_id: "bitcoin-cash",
  },
  cardano: {
    id: "cardano",
    name: "Cardano",
    symbol: "ADA",
    coincap_id: "cardano",
  },
  ripple: { id: "ripple", name: "Ripple", symbol: "XRP", coincap_id: "xrp" },
  dogecoin: {
    id: "dogecoin",
    name: "Dogecoin",
    symbol: "DOGE",
    coincap_id: "dogecoin",
  },
  polkadot: {
    id: "polkadot",
    name: "Polkadot",
    symbol: "DOT",
    coincap_id: "polkadot",
  },
  chainlink: {
    id: "chainlink",
    name: "Chainlink",
    symbol: "LINK",
    coincap_id: "chainlink",
  },
  stellar: {
    id: "stellar",
    name: "Stellar",
    symbol: "XLM",
    coincap_id: "stellar",
  },
  monero: { id: "monero", name: "Monero", symbol: "XMR", coincap_id: "monero" },
  tezos: { id: "tezos", name: "Tezos", symbol: "XTZ", coincap_id: "tezos" },
  eos: { id: "eos", name: "EOS", symbol: "EOS", coincap_id: "eos" },
  zcash: { id: "zcash", name: "Zcash", symbol: "ZEC", coincap_id: "zcash" },
  dash: { id: "dash", name: "Dash", symbol: "DASH", coincap_id: "dash" },
  solana: { id: "solana", name: "Solana", symbol: "SOL", coincap_id: "solana" },
};

export const frames = {
  "24H": { minutes: 15, count: 96 },
  "7D": { minutes: 60, count: 168 },
  "30D": { minutes: 1440, count: 30 },
};
export const settings = {
  startingCash: 10000,
  marketTTL: 60,
  levelCandles: 20,
  newsTTL: 300,
  newsWindowHours: 24,
  aiTTL: 600,
  primary: "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
  fallback: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  points: {
    checkin: 2,
    firstTrade: 10,
    pattern: 5,
    correct: 10,
    beatAI: 5,
    positiveROI: 3,
  },
  horizons: [1, 4, 24],
  weights: { trend: 3, momentum: 2, pattern: 1, news: 2, ai: 2 },
};
