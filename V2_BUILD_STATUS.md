# Goldplate Version 2 — Build status

## Included in this package

- Preserved the previous World Food & Account Upgrade as the working baseline.
- Responsive storefront and installable PWA manifest/service worker.
- Existing Google Identity Services sign-in backend flow (requires Google OAuth configuration).
- Existing WebAuthn passkey registration and authentication endpoints (requires HTTPS and RP configuration).
- Existing admin catalogue APIs for adding, editing, hiding foods and uploading food images.
- Existing admin payment-method configuration records and multi-currency catalogue fields.
- Existing customer, restaurant, delivery, finance, support and admin workspace previews.
- New additive PostgreSQL migration `database/upgrade_v2.sql` for customer addresses, favourites, reviews, promotions, audit events, settlement records, richer restaurant/product/order/delivery fields.
- This is a continuation package: no existing users, restaurants, products, orders or payments are intentionally dropped.

## Apply safely

1. Stop writes during the migration window if this is an active production database.
2. Make a verified PostgreSQL backup.
3. Confirm the previous `database/upgrade_2026_12.sql` migration has already been applied.
4. Run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/upgrade_v2.sql`.
5. Keep your existing environment secrets in the hosting provider. Do not commit `.env`.
6. Run `npm install`, then `npm start`.
7. Test on HTTPS before enabling Google login or passkeys.

## Still requires implementation/configuration before commercial launch

- Google OAuth client ID and authorized origins.
- HTTPS, WebAuthn RP ID and exact origin configuration.
- Durable image object storage instead of relying on ephemeral local uploads.
- Real payment-provider checkout, signed webhook verification, refund workflow and settlement reconciliation.
- Full production-grade role-specific screens and APIs for all six workspaces.
- Delivery assignment, live GPS updates, maps API key, routing and customer tracking UI.
- Server-side order pricing, stock reservation, tax/fee rules and multi-currency settlement rules.
- Email/SMS/push notification providers.
- Automated tests, monitoring, rate-limit review, security assessment and backup/restore drill.

The payment methods shown in the admin area are configuration/instructions, not proof that a bank or wallet transfer has been received. Never mark an order paid based only on a customer screenshot. Verify provider webhooks or reconcile bank transactions through an authorized provider.
