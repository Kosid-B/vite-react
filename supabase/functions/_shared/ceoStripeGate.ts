// Fail closed: stop new Checkout without losing already-started payment fulfillment.
export type StripePurpose = "checkout" | "webhook";
export type StripeProfile = "standard" | "dedicated-qa";

export const CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID = "acct_1UnaSnQ2QbglhXRP";

// The entrypoint selects the profile. Never infer it from a request or fall back to another merchant.
export function stripeEnvironmentName(profile: StripeProfile, name: string): string {
  return (profile === "dedicated-qa" ? "CEO_STRIPE_QA_DEDICATED_" : "CEO_STRIPE_") + name;
}

export function stripePurposeEnabled(purpose: StripePurpose, flags: { checkout?: string; webhook?: string }): boolean {
  // Both paths require an explicitly enabled webhook. Checkout also requires
  // its own opt-in. Unknown values never grant access.
  if (flags.webhook !== "true") return false;
  if (purpose === "webhook") return true;
  return purpose === "checkout" && flags.checkout === "true";
}

// Live begins disabled unless a separately approved CEO merchant ID and the known shared
// merchant ID are both provisioned. Never infer the merchant from the supplied API key.
export function stripeAccountConfigured(mode: unknown, account: unknown, dedicatedLive: unknown, sharedLive: unknown,
  profile: StripeProfile = "standard"): boolean {
  if (profile === "dedicated-qa") return mode === "test" && account === CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID;
  const isAccountId = (value: unknown): value is string =>
    typeof value === "string" && /^acct_[A-Za-z0-9]+$/.test(value);
  if (!isAccountId(account)) return false;
  if (mode === "test") return account !== CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID;
  return mode === "live" && isAccountId(dedicatedLive) && isAccountId(sharedLive) &&
    account === dedicatedLive && account !== sharedLive;
}
