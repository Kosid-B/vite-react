// verify_jwt = false: dedicated CEO Stripe Sandbox signing secret, QA project only.
import { ceoStripeWebhookHandler } from "../_shared/ceoStripeWebhookHandler.ts";

Deno.serve(ceoStripeWebhookHandler("dedicated-qa"));
