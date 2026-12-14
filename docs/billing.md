# Billing (SurveyTool Pro)

- **Free, no account:** CSV to DXF, Auto Resection (online and offline download), Downloads, Help, local projects.
- **Pro:** every other tool, unlimited saved projects, files up to 250 MB.
- **Prices:** US$19/month or US$190/year; NZ$35/month or NZ$350/year for New Zealand. NZD is a currency option on the same Stripe prices, so Checkout charges NZD automatically for NZ customers, and the site shows NZD to visitors whose device is set to New Zealand. New subscribers get a 7-day free trial (card required; cancel before day 7 and nothing is charged). The trial is offered once per account.

## How it works

1. A visitor opens a Pro tool → `ProGate` shows the paywall (sign up / start trial).
2. `/api/create-checkout` opens Stripe Checkout for the monthly or yearly price.
3. Stripe calls `/api/stripe-webhook` on subscription events → `subscriptions` row is saved and `profiles.plan` becomes `pro` (`active`, `trialing`, `past_due`) or `free`.
4. `/api/customer-portal` lets subscribers change plan, update card or cancel.

The paywall checks the plan in the browser. That's enough to stop casual use, but the tools run client-side, so it is not tamper-proof.

## Environment variables (Vercel project `surveytool-cpf9`)

| Variable | Where it comes from |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project settings → API |
| `SUPABASE_URL` | Same project URL |
| `SUPABASE_SECRET_KEY` | Supabase → Project settings → API keys → secret key (server only) |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys → secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook `https://www.surveytool.io/api/stripe-webhook` |
| `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_YEARLY_PRICE_ID` | Stripe product "SurveyTool Pro" |
| `VITE_BILLING_ENABLED` | Set to `true` **last**, once everything above is set and a test checkout works |

Redeploy after changing any variable; `VITE_` values are baked in at build time.

Also turn on the Customer portal in Stripe (Settings → Billing → Customer portal) so "Manage billing" works.
