// /api/v1/webhooks: payment-gateway and WhatsApp webhooks.
//
// This router is mounted in app.ts BEFORE express.json(), with express.raw(), so handlers get
// the exact bytes that were signed. Never parse and re-serialise a body before checking its
// signature. Razorpay handlers arrive in Phase 3 and WhatsApp status handlers in Phase 4.
import { Router } from 'express';

export const webhooksRouter = Router();
