# Goldplate Version 2 — Global Restaurant Marketplace

This upgrade continues the existing marketplace project. It adds Google sign-in, device passkeys, administrator food catalogue management, food photo upload, multi-currency price fields, and administrator-managed payment instructions.

## Important: preserve your existing data

**Do not drop, delete, or recreate your production database.** The new file `database/upgrade_2026_12.sql` is an additive migration. It adds columns and tables and backfills new price columns from existing records. It does not delete existing users, restaurants, products, orders, or payments.

1. Take a PostgreSQL backup before any schema change.
2. For an existing marketplace database, run only:

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/upgrade_2026_12.sql
   ```

3. For a brand-new database only, run `database/schema.sql` first, then `database/upgrade_2026_12.sql`.
4. Keep the existing `DATABASE_URL` pointing to the same database if you want to keep the old records.

## Version 2 foundation and features

### 1. Google sign-in

- Uses Google Identity Services in the browser.
- The backend verifies the Google ID token and its audience before issuing a marketplace session.
- A verified Google email creates a customer account if one does not already exist; an existing account keeps its current role.
- Google sign-in is not active until you configure a Google OAuth **Web application** client ID.

Setup:
1. Create a Google Cloud project and configure the OAuth consent screen.
2. Create an OAuth client ID of type **Web application**.
3. Add your exact website origin to **Authorized JavaScript origins** (for example `https://yourname.github.io`).
4. Put the public client ID in `config.js` as `window.GOOGLE_CLIENT_ID = "...apps.googleusercontent.com"`.
5. Set the same value as `GOOGLE_CLIENT_ID` in the backend hosting environment.
6. Redeploy the frontend and backend.

The Google client ID is public configuration. Never put a Google client secret in browser code.

### 2. Fingerprint / face / device passkey sign-in

Passkeys use the browser's WebAuthn API. Android Chrome may ask for a fingerprint, face unlock, or the device screen-lock PIN depending on the phone and its configuration. The website cannot choose which biometric the phone uses, and it cannot read or store a fingerprint or face image.

- Sign in normally first.
- Press **Enable fingerprint / face / device passkey** in your account dashboard.
- Approve the Android/Chrome prompt.
- Next time, enter your account email in the sign-in form and press **Use fingerprint / face / device passkey**.

Passkeys require HTTPS (localhost is allowed for development). Configure these backend variables to match the frontend origin exactly:

- `WEBAUTHN_RP_NAME`: marketplace display name.
- `WEBAUTHN_RP_ID`: hostname of the website, without `https://` or a path.
- `WEBAUTHN_ORIGIN`: exact website origin, including scheme, e.g. `https://market.example.com`.

For a cross-hosted frontend, use the frontend hostname/origin, not the API hostname. GitHub Pages' shared `github.io` domain may not be a suitable relying-party domain for passkeys; a custom domain is recommended. The demo keeps short-lived WebAuthn challenges in server memory; use Redis or another shared challenge store before running multiple backend instances.

### 3. World food catalogue

- Admin can add a food item under any of the seven continent options.
- Enter the country, cuisine, category, description, price and ISO 4217 currency code (for example `NGN`, `USD`, `GBP`, `EUR`).
- Admin can upload a JPG, PNG or WebP food image up to 5 MB, or provide an image URL.
- Admin can update a product price and disable a food item without deleting the database row.
- Existing food rows are retained. New continent/country/cuisine fields are populated with safe defaults for old rows.

The admin form associates a food item with an existing restaurant. The restaurant must be approved before its products appear in the public menu. This upgrade does not create restaurant records automatically.

Uploaded images currently go into the server's `uploads/` folder. Many cloud hosts use temporary filesystems; for production, change this to durable object storage (such as S3-compatible storage or the provider's persistent disk) and configure backups.

### 4. Payment methods and currencies

- Admin can add display names and instructions for bank transfer, OPay, PalmPay, international bank transfer, PayPal or other providers.
- Admin can set a 3-letter currency code, account name, account number, bank/provider name, instructions, and enable/disable the option.
- Customers can retrieve enabled options from `GET /api/payment-methods`.
- Product and new order records now have currency amount fields. Orders cannot mix currencies.

**Payment methods are configuration/instructions only, not a live payment gateway.** No card charge, wallet debit, bank transfer confirmation, or automatic OPay/PalmPay settlement is performed by this starter. Before accepting money, integrate each provider's official server-side API, verify signed webhooks, check payment amount/currency/order reference, prevent replay, and reconcile refunds. Never mark an order paid based only on a browser message or customer screenshot. Do not store bank login passwords, card PINs, OTPs, or customers' banking credentials.

## Backend setup

Requirements: Node.js 20+ and PostgreSQL 14+.

```bash
npm install
cp .env.example .env
```

Set these environment variables securely on your backend host (not in GitHub):

- `DATABASE_URL`
- `JWT_SECRET` (random, long, at least 32 characters)
- `CLIENT_ORIGIN` (exact frontend origin if hosted separately)
- `GOOGLE_CLIENT_ID`
- `WEBAUTHN_RP_NAME`
- `WEBAUTHN_RP_ID`
- `WEBAUTHN_ORIGIN`
- `PUBLIC_API_URL` (public HTTPS backend URL for uploaded image URLs)
- `DB_SSL=true` when required by your PostgreSQL host

Create the first admin account using secure environment variables `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`, then run:

```bash
npm run create-admin
npm start
```

Do not commit `.env`, provider secrets, real customer data, or database backups to GitHub.

## Frontend / GitHub Pages

If GitHub Pages hosts the frontend and another service hosts the API, set `window.GOLDPLATE_API_URL` in `config.js` to the backend's HTTPS URL (without a trailing slash). Add the GitHub Pages origin to the backend's `CLIENT_ORIGIN`. Deploy the backend separately; GitHub Pages cannot run Express or PostgreSQL.

After replacing frontend files, update the service-worker cache version so Android Chrome fetches the new code. If the old UI persists, clear the site's cached data in Chrome and reload.

## Security and production checklist

- Use HTTPS for the frontend and API.
- Keep `JWT_SECRET`, `DATABASE_URL`, payment API secrets and admin credentials in host environment variables.
- Configure Google OAuth origins exactly.
- Use a custom domain for reliable passkey RP configuration.
- Move WebAuthn challenges to Redis/shared storage for multiple server instances.
- Use durable private object storage and image scanning for uploaded images.
- Add email verification, password reset, session revocation, audit logging, monitoring, backups and restore drills.
- Add provider-specific payment APIs and signed webhook verification before live transactions.
- Test role permissions and all order flows before public launch.

This is an upgrade starter, not a completed payment-certified or production-audited marketplace. The old schema and data are intentionally preserved by the migration.


## Version 2 database expansion

After applying the earlier `database/upgrade_2026_12.sql`, back up the database and run:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/upgrade_v2.sql
```

This migration is additive. It adds addresses, favourites, reviews, promo codes, admin audit records, settlement records and additional fields for restaurant, product, order and delivery workflows. See `V2_BUILD_STATUS.md` and `docs/V2_MODULE_MAP.md` for included foundations and remaining production tasks.

## Version 2 launch checklist

- [ ] Configure Google OAuth client ID and allowed origins.
- [ ] Configure HTTPS and WebAuthn relying-party settings.
- [ ] Configure persistent object storage for food images.
- [ ] Connect payment provider checkout and verify signed webhooks.
- [ ] Complete and test all six role workspaces.
- [ ] Configure delivery maps, assignment and GPS updates.
- [ ] Test admin authorization, audit trail and account suspension.
- [ ] Test order totals and currency/settlement rules on the server.
- [ ] Run security, accessibility, mobile and restore tests.
