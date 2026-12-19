// Fail closed: stop new Checkout without losing already-started payment fulfillment.
export type StripePurpose = "checkout" | "webhook";

export function stripePurposeEnabled(purpose: StripePurpose, flags: { checkout?: string; webhook?: string }): boolean {
  // Both paths require an explicitly enabled webhook. Checkout also requires
  // its own opt-in. Unknown values never grant access.
  if (flags.webhook !== "true") return false;
  if (purpose === "webhook") return true;
  return purpose === "checkout" && flags.checkout === "true";
}
