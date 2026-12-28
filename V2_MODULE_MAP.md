# Goldplate V2 — Module map

| Module | Current foundation | V2 expansion |
|---|---|---|
| Customer | Registration, login, cart, menu | Saved addresses, favourites, reviews, scheduled orders |
| Restaurant | Restaurant application and order foundations | Menu operations, opening hours, fulfilment, settlement statements |
| Delivery | Delivery role foundation | Assignment, acceptance, pickup/delivery timestamps, GPS updates |
| Finance | Payment configuration foundation | Reconciliation, refunds, settlement batches, exports |
| Support | Support role and ticket schema | Case queues, order-linked disputes, resolution audit |
| Admin | User, restaurant, food and payment configuration | Audit trail, promotions, catalogue controls, reporting |
| Global catalogue | Continent/country/cuisine and currency fields | Food/drink type, tags, preparation and stock fields |
| Performance | Responsive site, PWA and service worker | CDN, optimized images, caching strategy and monitoring |

## Six role areas
1. Customer
2. Restaurant owner
3. Delivery agent
4. Finance
5. Customer support
6. Main administrator

## Global catalogue taxonomy
Use the continent, country, cuisine, category and food type fields together. Admins can create new category values; do not hard-code a limited menu of dishes. Drinks should use `food_type = 'drink'`.

## Security principles
- Role checks must happen on the backend, not only by hiding buttons.
- Never store passwords, biometric templates, card PINs or OTPs in frontend storage.
- Use WebAuthn/passkeys for device biometric prompts.
- Keep provider secret keys only in server environment variables.
- Verify payment signatures server-side and use idempotency keys for payment callbacks.
