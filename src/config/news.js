// Feed locations and attribution are shared by the Worker and both web builds.
export const publishers = [
  { name: "CoinDesk", feed: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { name: "Cointelegraph", feed: "https://cointelegraph.com/rss" },
  { name: "crypto.news", feed: "https://crypto.news/feed/" },
  { name: "BeInCrypto", feed: "https://beincrypto.com/feed/" },
];
export const searchFeed = {
  name: "Google News",
  feed: "https://news.google.com/rss/search",
};
export const apiFeed = {
  name: "NewsAPI",
  feed: "https://newsapi.org/v2/everything",
};
export const headlineSources = [...publishers, searchFeed, apiFeed].map(
  ({ name, feed }) => ({
    name,
    url: new URL(feed).origin + "/",
  }),
);
