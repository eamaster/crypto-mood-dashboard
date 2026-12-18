// Only a reviewed public donation handle belongs here. An empty handle disables payments.
export function donationPage(handle) {
  return typeof handle === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(handle)
    ? "https://nowpayments.io/donation/" + handle
    : null;
}

export const support = {
  url: donationPage("hesam_innovation"),
  repository: "https://github.com/eamaster/crypto-mood-dashboard",
  starLabel: "Star on GitHub",
  starHint: "Choose Star on GitHub to help others find Crypto Mood.",
  starTooltip: "Open the project on GitHub in a new tab",
  label: "Support this project",
  shortLabel: "Support",
  title: "Support Independent Innovation",
  description:
    "Help keep market data and paper trading accessible to everyone.",
  terms:
    "Donations are optional. They don’t fund your paper wallet or guarantee features or services.",
  payment:
    "Choose a crypto amount on Dreamwebapp’s secure NOWPayments page. It opens in a new tab.",
  offline: "Connect to the internet to open GitHub or the donation page.",
  unavailable: "Contributions are currently unavailable.",
  dismiss: "Not now",
  close: "Close support",
};
