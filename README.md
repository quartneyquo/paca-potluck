# Paca Potluck

A responsive holiday potluck planner built with Next.js and Convex. Hosts use passkeys. Each event has its own invite link, menu and alpaca place cards. Guests at standalone events verify an email address or phone number with Clerk. At Partiful-linked events, hosts can open one shared link where guests enter their name and create a place card without a Paca account. Guests receive a private edit link, and the browser remembers their card. Hosts can also issue individual links to confirmed guests. They can return on another device with the same guest account. An existing browser-based RSVP can be linked by opening it in its original browser, signing in and saving it.

## Local development

Install packages with `pnpm install`. Run `pnpm exec convex dev` against the project's development deployment, and run `pnpm dev` in a second terminal. Open http://localhost:59687. Use the same hostname and port for the Convex Auth `SITE_URL` setting. A new deployment also needs its own Convex Auth signing keys.

## Guest sign-in

Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` in the local frontend’s `.env.local`. On the matching Convex development deployment set `CLERK_JWT_ISSUER_DOMAIN` to the Clerk Frontend API origin and `CLERK_SECRET_KEY` to that instance’s backend key. Use Clerk’s Convex integration or a Clerk JWT template named `convex` with the audience `convex`, then sync the backend with `pnpm exec convex dev --once`.

The local development instance accepts either a verified phone number (SMS code) or a verified email address. Guests can complete registration with either one. Each RSVP saved through Clerk belongs to that account. Email addresses and phone numbers stay in Clerk and are omitted from the guest list. A plus-one shares the primary guest’s RSVP.

## Hosting

Build with `pnpm build` and start with `pnpm start`. Configure `NEXT_PUBLIC_CONVEX_URL` at build time. Set the destination backend's `SITE_URL` to the public HTTPS origin before registering host passkeys there. Invite links use the frontend origin. Anyone who receives an invite link can see its event details, location, menu and attending guests. Hosts can create a linked table with just a Partiful invite URL. Paca Potluck copies the public event details and cover at creation. Private or unavailable details stay on the original invitation. Linked events keep their official attendance on Partiful. In the invite’s **One link for your potluck** panel, the host can open and copy a stable shared link for Partiful’s **Custom link or text** field. Anyone with the shared link can create a card. Closing new place cards allows guests with private edit links to update their saved cards. The **Individual guest links** section lets the host import a Partiful Going CSV or enter a confirmed guest’s name. The host shares each personal link privately. Reopening that link edits the same card. Hosts can disable links when attendance changes. Re-importing adds guests, and Partiful RSVP changes require host review.

## Public deployment

Hosts and guests use https://potluck.courtneyko.com. New host passkeys belong to that domain. Existing public passkeys use their original relying party, paca-potluck.vercel.app. Keep its HTTPS alias and `/.well-known/webauthn` endpoint active so browsers supporting related origins can use those passkeys from the custom domain. Keep the existing `public-passkey` provider and legacy `PUBLIC_SITE_URL` for those credentials and existing Luma client registrations. Local hosts continue using the local passkey provider.

To connect an existing local host account, sign in locally and choose **Manage online**. The five-minute, single-use connection signs into the same account on the public site, where the host can save a passkey for the new address. Only hashes of connection keys are stored.

## Self-service Luma calendars

Any host can sign up with a passkey, create their own standalone potluck, or open `/host?mode=luma` to connect their own Luma calendars. Hosts choose **Connect with Luma**, authorize Paca, select a managed calendar, and choose an event or paste its link. OAuth connections use the official Luma MCP server for event details and paginated guest lists. A Convex cron checks due connections once per minute; each event is scheduled at two-minute intervals, so RSVP changes usually arrive within 2–3 minutes. **Sync now** starts an immediate refresh. Luma currently grants view/manage access at consent; Paca’s production adapter invokes only read tools. Paca is displayed as an unverified app by Luma.

The advanced API-key option remains available for Luma Plus calendars. It verifies the key with Luma and creates a calendar-specific webhook for guest and event updates. If webhook activation fails, the connection supports manual sync and offers an activation retry after 90 seconds.

`LUMA_ENCRYPTION_KEY` is a 32-byte hex encryption key held only in the Convex deployment environment. Keep it backed up securely and do not rotate it without re-encrypting stored credentials. Calendar keys, OAuth access/refresh tokens, and webhook secrets are stored only as AES-GCM ciphertexts, bound to their host with authenticated data. Public queries return labels and status, never credentials or ciphertext. Each event’s sync and webhook are bound to its calendar connection and owner. Multiple hosts cannot access each other’s keys, calendars, events, or private guest lists. Disconnect clears stored credentials and disables sync and guest access. It does not revoke the provider-side OAuth grant; hosts can also revoke Paca in Luma’s connected-app settings. API-key hosts may remove the orphaned Paca webhook in Luma’s Developer settings.

The original `LUMA_API_KEY` / `LUMA_HOST_USER_ID` / `LUMA_WEBHOOK_SECRET` settings are retained only for backward compatibility with previously operator-connected events. New self-service connections never share those credentials. Importing an existing event using its owner’s new connection transfers its sync to that connection.

Guest-requested email codes require the platform operator to configure `RESEND_API_KEY` and `LUMA_EMAIL_FROM` with a verified sender on Convex. The host screen reports whether email delivery is ready, and warns hosts to wait before sharing a verified guest link if it is not. API and email services must be smoke-tested with real credentials after connection; automated tests mock external responses and do not send mail.

Hosts copy one `/invite/<slug>/join` link for their event. Approved guests verify their RSVP email with a six-digit code, then choose an alpaca, color, and dish without creating a Paca account. Source RSVP changes preserve dishes, enforce approved ticket counts, and remove declined/removed guests from the menu. Private locations, covers, descriptions, menus and place cards require the host or a verified guest. Source phone numbers and registration answers are discarded. Stored guest emails and private edit keys are hashed. Codes expire in ten minutes, allow five attempts and have per-email and per-event send limits.

Run `pnpm test` for guest privacy, verification, signature validation, pagination, multiple-host isolation, credential encryption and independent event creation.

## Optional GMI covers

On the Convex deployment, set `GMI_API_KEY` and `GMI_HOST_USER_ID` (the authorized host’s Convex `users` document ID). The selected host can open **Edit event → Create with GMI**, enter a prompt and review the estimate before generating one image. The app uses the [GMI Gemini 3 Pro Image endpoint](https://docs.gmicloud.ai/model-quickstarts/image/gemini-3-pro-image). Uploaded images and built-in covers work independently.

California autocomplete uses bundled U.S. Census TIGER street ranges, DataSF addresses and GeoNames postal names. The form also accepts manually entered locations.

## Luma OAuth configuration

Set Convex `PUBLIC_SITE_URL` and frontend `NEXT_PUBLIC_SITE_URL` to the same public HTTPS origin. Luma retrieves the Client ID Metadata Document at `/api/luma/client`; both the custom domain and the original client origin are registered for the `/api/luma/connect` callback. No OAuth client secret or per-host API key is required. Local frontend testing uses the published callback, so connect on the public site.

The callback uses PKCE S256, single-use state bound to an HttpOnly browser cookie, and server-owned host identity. Tokens stay encrypted on Convex. Refresh leases prevent concurrent refresh-token rotation, and disconnected credentials cannot be restored by an in-flight refresh. MCP tokens are never sent to the older API-key REST adapter.
