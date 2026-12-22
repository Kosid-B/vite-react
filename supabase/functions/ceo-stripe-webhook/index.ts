// verify_jwt = false: dedicated Stripe signing secret, persisted checkout mapping and atomic invoice fulfillment.
import { ceoStripeWebhookHandler } from "../_shared/ceoStripeWebhookHandler.ts";

Deno.serve(ceoStripeWebhookHandler("standard"));
