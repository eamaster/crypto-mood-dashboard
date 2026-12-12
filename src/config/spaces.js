import { SUPPORTED_COINS } from "./constants";

export const spaceRules = { nameLength: 48, owned: 12, page: 25 };
export const newsChannels = Object.values(SUPPORTED_COINS).map(
  ({ id, name }) => ({
    id: "news/" + id,
    title: name + " news",
    kind: "news",
    coin: id,
  }),
);

export const spaceRoutes = {
  list: "/api/chat/spaces",
  create: "/api/chat/spaces/create",
  membership: "/api/chat/spaces/membership",
};
