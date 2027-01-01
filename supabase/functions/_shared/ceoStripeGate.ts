// Fail closed: stop new Checkout without losing already-started payment fulfillment.
export type StripePurpose = "checkout" | "webhook";
export type StripeProfile = "standard" | "dedicated-qa";

export const CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID = "acct_1UnaSnQ2QbglhXRP";
// Buff approved the company's main merchant on 23 December 2026.
// Exact IDs verified from active CEO products on that merchant.
export const CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID = "acct_1TFsTE6wG7X6hawP";
export const CEO_STRIPE_COMPANY_LIVE_PRICE_IDS = {
  starter_monthly: "price_1UoD4E6wG7X6hawP3D5MFosj",
  starter_yearly: "price_1UoD9M6wG7X6hawPTXuyWJ0F",
  growth_monthly: "price_1UoD4e6wG7X6hawPFilqziuQ",
  growth_yearly: "price_1UoD9M6wG7X6hawPCEq7EbBj",
  scale_monthly: "price_1UoD4d6wG7X6hawPgwcb7CSG",
  scale_yearly: "price_1UoD9L6wG7X6hawP5CU5rNKc",
} as const;

export function companyLivePriceMapMatches(prices: Record<string, string>): boolean {
  const entries = Object.entries(CEO_STRIPE_COMPANY_LIVE_PRICE_IDS);
  return Object.keys(prices).length === entries.length &&
    entries.every(([name, id]) => prices[name] === id);
}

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

// A shared company merchant requires an explicit opt-in and the exact approved account.
// Preserve the dedicated path and never infer the merchant from the supplied API key.
export function stripeAccountConfigured(mode: unknown, account: unknown, dedicatedLive: unknown, sharedLive: unknown,
  profile: StripeProfile = "standard", companyLiveApproved?: unknown): boolean {
  if (profile === "dedicated-qa") return mode === "test" && account === CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID;
  const isAccountId = (value: unknown): value is string =>
    typeof value === "string" && /^acct_[A-Za-z0-9]+$/.test(value);
  if (!isAccountId(account)) return false;
  if (mode === "test") return account !== CEO_STRIPE_DEDICATED_QA_ACCOUNT_ID;
  if (mode === "live" && companyLiveApproved === "true") {
    return account === CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID && sharedLive === CEO_STRIPE_COMPANY_LIVE_ACCOUNT_ID;
  }
  return mode === "live" && isAccountId(dedicatedLive) && isAccountId(sharedLive) &&
    account === dedicatedLive && account !== sharedLive;
}
