import { ANNUAL_MONTHS_CHARGED, CEO_MONTHLY_PRICE_THB } from "./ceoPlanPricing.ts";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";
import { stripeAccountConfigured, stripePurposeEnabled, type StripePurpose } from "./ceoStripeGate.ts";

export const PROJECT = "ceo-ai-thailand";
export type Plan = keyof typeof CEO_MONTHLY_PRICE_THB;
export type Cycle = "monthly" | "yearly";
export const isPlan = (value: unknown): value is Plan =>
  typeof value === "string" && Object.hasOwn(CEO_MONTHLY_PRICE_THB, value);
export const isCycle = (value: unknown): value is Cycle => value === "monthly" || value === "yearly";
export const totalAmount = (plan: Plan, cycle: Cycle) => CEO_MONTHLY_PRICE_THB[plan] * 100 * (cycle === "yearly" ? ANNUAL_MONTHS_CHARGED : 1);
export const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export interface Intent {
  id: string;
  workspace_id: string;
  owner_id: string;
  account_id: string;
  livemode: boolean;
  plan: Plan;
  cycle: Cycle;
  price_id: string;
  amount_minor: number;
  state: "pending" | "active" | "expired" | "canceled";
  created_at: string;
  session_id: string | null;
  subscription_id: string | null;
  customer_id: string | null;
}

export function configuration(purpose: StripePurpose) {
  const secret = Deno.env.get("CEO_STRIPE_SECRET_KEY") ?? "";
  const signingSecret = Deno.env.get("CEO_STRIPE_WEBHOOK_SECRET") ?? "";
  const account = Deno.env.get("CEO_STRIPE_ACCOUNT_ID") ?? "";
  const mode = Deno.env.get("CEO_STRIPE_MODE");
  const taxRate = Deno.env.get("CEO_STRIPE_VAT_RATE_ID") ?? "";
  if (!stripePurposeEnabled(purpose, {
    checkout: Deno.env.get("CEO_STRIPE_CHECKOUT_ENABLED"),
    webhook: Deno.env.get("CEO_STRIPE_WEBHOOK_ENABLED"),
  }) ||
    (mode !== "test" && mode !== "live") || !new RegExp("^(sk|rk)_" + mode + "_").test(secret) ||
    !signingSecret.startsWith("whsec_") || !stripeAccountConfigured(
      mode, account,
      Deno.env.get("CEO_STRIPE_DEDICATED_LIVE_ACCOUNT_ID"),
      Deno.env.get("CEO_STRIPE_SHARED_LIVE_ACCOUNT_ID"),
    ) || !taxRate.startsWith("txr_")) return null;
  // QA must never use live mode, even if project secrets are incorrectly copied.
  const projectUrl = Deno.env.get("SUPABASE_URL");
  if (mode === "live" ? projectUrl !== "https://waigsnxhrlwtiotspaim.supabase.co" :
    projectUrl !== "https://tdeuyycqbbktacmxgktn.supabase.co") return null;
  let prices: Record<string, string>;
  try { prices = JSON.parse(Deno.env.get("CEO_STRIPE_PRICE_IDS") ?? "{}"); } catch { return null; }
  if (!prices || typeof prices !== "object") return null;
  return {
    account, livemode: mode === "live", signingSecret, taxRate, prices,
    stripe: new Stripe(secret, { apiVersion: "2025-01-27.acacia" }),
  };
}

export async function assertAccount(config: NonNullable<ReturnType<typeof configuration>>, purpose: StripePurpose = "checkout") {
  const account = await config.stripe.accounts.retrieve();
  if (account.id !== config.account || (purpose === "checkout" && !account.charges_enabled)) throw new Error("account_mismatch");
}

export async function assertPrice(config: NonNullable<ReturnType<typeof configuration>>, plan: Plan, cycle: Cycle) {
  const id = config.prices[plan + "_" + cycle];
  if (!id?.startsWith("price_")) throw new Error("price_not_configured");
  const [price, tax] = await Promise.all([
    config.stripe.prices.retrieve(id, { expand: ["product"] }),
    config.stripe.taxRates.retrieve(config.taxRate),
  ]);
  const product = price.product;
  if (!price.active || price.livemode !== config.livemode || price.currency !== "thb" ||
    price.unit_amount !== totalAmount(plan, cycle) || price.tax_behavior !== "inclusive" ||
    price.recurring?.interval !== (cycle === "yearly" ? "year" : "month") || price.recurring.interval_count !== 1 ||
    typeof product === "string" || ("deleted" in product && product.deleted) ||
    !("metadata" in product) || product.metadata.project !== PROJECT || !product.active ||
    !tax.active || tax.livemode !== config.livemode || !tax.inclusive || tax.percentage !== 7) {
    throw new Error("catalog_mismatch");
  }
  return id;
}

export const objectId = (value: string | { id: string } | null | undefined) =>
  typeof value === "string" ? value : value?.id ?? "";
