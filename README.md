# The Moral Coalition website

The public website renders complete HTML from the migrated page templates and the currently published content. The original Wix export, source screenshots, and media archive live in the adjacent migration workspace. Runtime rendering has no Wix package, credential, or API requirement. The event feed, production membership intake, and GoFundMe use the existing TMC integrations. Preview forms write sample submissions to their own SQLite database.

## Local preview

$ npm ci
$ npm run assets
$ npm start

Open http://127.0.0.1:4173/ and http://127.0.0.1:4173/_manage/. The editor is available through loopback in development. It saves drafts, publishes to the local preview, and restores a prior publication. An isolated browser test uses a separate in-memory database on port 4179.

Run npm run check -- --media, npm test, and npm run test:browser. Set TMC_BROWSER_CHANNEL=chrome to use an installed Chrome instead of Playwright Chromium. On a fresh machine, run npx playwright install chromium first. The CI workflow checks the portable templates and runs the server tests without requiring the asset bundle.

## Importing and delivering media

Run node migration/capture.mjs to retrieve the pages listed in the preserved sitemaps into .cache/. Use --refresh only for a deliberate source reconciliation. Run npm run migrate to convert the capture into static presentation templates, public CMS rows, and the route and media catalogs. Keep migration/capture.mjs pointed at the Wix source before cutover. It must never be run against the replacement to regenerate its own baseline. The adjacent public-assets archive is preferred when running npm run assets. The importer checks the hashes from discovery/asset-manifest.json whenever available and generates size variants. Store public/media/ and its hashes with a release or private media backup. Production releases use an already staged copy and never need to contact the original asset hosts.

The normalized HTML and CSS retain the original component identifiers and responsive layout. Script and app markup are filtered during import. Presentation styles derive from the original site. The custom population of the FAQ, forms, gallery, team, videos, and portal events is maintained in src/widgets.mjs. The original 1023px breakpoint is preserved and the editor supports an additional mobile override at 600px.

## Editor and publishing

The portal checks its existing session and administrator role before forwarding management traffic over loopback. Set the same randomly generated service key (at least 32 characters) as TMC_WEBSITE_EDITOR_KEY on both services. Use the configured TMC_WEBSITE_EDITOR_PORT on the portal, and set TMC_WEBSITE_MANAGED=true on the website. The editor serves protected draft frames with the same renderer as the public site. The prototype uses SortableJS for section reordering and offers button alternatives. Scope includes inline and form-based text updates, styling, supported new sections and blocks, resizing, viewport overrides, per-page SEO, versioned drafts, and version restoration. Page routes, theme tokens, and imported media are maintained as source in this version. Puck provides a React-specific structured editor, GrapesJS owns a mutable HTML/CSS editor model, Moveable provides transforms, and dnd-kit provides sensors and sortable interaction patterns. A lightweight sorting controller was chosen to retain the existing HTML/CSS templates and keep editing code out of the public page.

Saving never advances the publication pointer. Publishing snapshots all page documents in a SQLite transaction and updates the pointer only after the revision exists. Conflicting versions return 409. History and export require administrator access. The data store requires a private directory, and backups must exclude public web access.

## Private Oracle preview and rollback

The preview unit is separate from the portal and binds to 127.0.0.1:4173 with resource limits. It uses its own state directory. Check /healthz and X-Robots-Tag before enabling access. Access the private listener through an authenticated SSH tunnel such as ssh -N -L 4180:127.0.0.1:4173 ubuntu@portal-origin.themoralcoalition.org with the approved SSH identity. Browse http://127.0.0.1:4180/. If a reverse proxy is later approved, set a preview password and verify HTTP authentication and noindex before pointing external DNS at it. Inspect existing Caddy configuration before adding a separate site stanza.

To release, stage an immutable directory under /opt/tmc-website-preview/releases with the tracked source, a matching asset bundle, and npm ci --omit=dev --ignore-scripts. Repoint /opt/tmc-website-preview/current by atomically replacing its symlink, then restart only tmc-website-preview.service. Roll back by pointing the symlink at the previous compatible release and restarting the website preview unit. Stop the preview with systemctl stop tmc-website-preview. Database restoration is independent. Use node ops/backup.mjs SOURCE NEW_DESTINATION to make an online SQLite backup and verify its integrity. Restore into a private test path and run the service at another port to verify content before replacing a persistent database. Retain the matching asset bundle alongside the database and place backups in the existing approved encrypted off-site backup target before cutover.

## Production prerequisites

Keep preview settings until cutover is approved. Production contact intake requires the existing Resend account and a domain-appropriate Turnstile site and secret. Set TMC_CONTACT_SITE_KEY, TMC_CONTACT_SECRET, TMC_CONTACT_RESEND_KEY, TMC_CONTACT_FROM, and TMC_CONTACT_TO only after approving the destination and testing against isolated provider credentials. Membership uses the existing portal endpoint and existing primary-site origin policy. The portal's independent newsletter mode is gated by TMC_WEBSITE_CONTACTS_MODE=portal. Reconcile Wix contacts, verification, opt-in, unsubscribe and suppression history before enabling it. The verified-consent table does not send campaigns. Contact notifications retry automatically for up to 23 hours from receipt. Operators need to reconcile unnotified submissions after that window against the provider's delivery history before retrying manually.

Review the screenshot differences, blog interactive features and media rights before cutover. Confirm the legacy submission, payment, invoice and contact record disposition without introducing personal data into preview. The legacy /blank redirect still points to /offers, which returns 404 on Wix. The two retired leadership portal redirects point to the active TMC Portal in the rewrite. The actual DNS zone and email records must be preserved and verified before any nameserver changes. Existing domain renewal and hosted donation payment processing are separate from the website release.
