// Fail closed: stop new Checkout without losing already-started payment fulfillment.
export type StripePurpose = "checkout" | "webhook";

export function stripePurposeEnabled(purpose: StripePurpose, flags: { checkout?: string; webhook?: string }): boolean {
  // Both paths require an explicitly enabled webhook. Checkout also requires
  // its own opt-in. Unknown values never grant access.
  if (flags.webhook !== "true") return false;
  if (purpose === "webhook") return true;
  return purpose === "checkout" && flags.checkout === "true";
}

// Live begins disabled unless a separately approved CEO merchant ID and the known shared
// merchant ID are both provisioned. Never infer the merchant from the supplied API key.
export function stripeAccountConfigured(mode: unknown, account: unknown, dedicatedLive: unknown, sharedLive: unknown): boolean {
  const isAccountId = (value: unknown): value is string =>
    typeof value === "string" && /^acct_[A-Za-z0-9]+$/.test(value);
  if (!isAccountId(account)) return false;
  if (mode === "test") return true;
  return mode === "live" && isAccountId(dedicatedLive) && isAccountId(sharedLive) &&
    account === dedicatedLive && account !== sharedLive;
}
