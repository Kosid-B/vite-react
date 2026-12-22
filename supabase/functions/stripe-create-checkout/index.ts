// verify_jwt = true; authenticated workspace owner, server-owned catalog and purchase intent.
import { ceoStripeCheckoutHandler } from "../_shared/ceoStripeCheckoutHandler.ts";

Deno.serve(ceoStripeCheckoutHandler("standard"));
