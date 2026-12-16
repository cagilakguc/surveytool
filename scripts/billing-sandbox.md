# SurveyTool Pro sandbox

Run `node scripts/validate-billing.mjs` with Node 24 for offline simulations.

For integration testing, use a separate Supabase project with the same schema and a Stripe sandbox. Never use the production database or copy production keys. Run `node scripts/prepare-stripe-sandbox.mjs` after installing dependencies with the sandbox STRIPE_SECRET_KEY supplied securely. It creates or reuses monthly and yearly test prices in USD and NZD.

Set branch-specific Preview variables from .env.example, replacing both price IDs with the script output. Use the test project URL for SUPABASE_URL, VITE_SUPABASE_URL and BILLING_SANDBOX_SUPABASE_URL. Configure the test project's matching publishable and server keys. Keep all secrets server-side. Enable subscription cancellation in the sandbox customer portal.

Point the sandbox webhook at the stable preview branch URL under /api/stripe-webhook. Ensure Stripe can reach that endpoint. Subscribe to customer.subscription.created, updated, deleted, paused and resumed events. Set the signing secret as STRIPE_WEBHOOK_SECRET. Set VITE_BILLING_ENABLED=true only on the isolated preview and redeploy.

With fresh test accounts check both intervals and currencies, the seven-day trial, return to the preview, and the Pro profile update. Exercise cancellation through Manage billing and confirm access ends when the subscription ends. Confirm resubscription skips the trial. Check /downloads while signed out. Keep production closed until these checks pass.
