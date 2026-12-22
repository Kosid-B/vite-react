// verify_jwt = true; dedicated CEO Stripe Sandbox on the exact QA project only.
import { ceoStripeCheckoutHandler } from "../_shared/ceoStripeCheckoutHandler.ts";

Deno.serve(ceoStripeCheckoutHandler("dedicated-qa"));
