# The Moral Coalition website

The public website renders complete HTML from the migrated page templates and the currently published content. Runtime rendering uses local templates and media and requires no Wix service or credentials. The event feed, production membership intake, and GoFundMe use the existing TMC integrations. Preview forms write sample submissions to their own SQLite database.

## Local preview

$ npm ci
$ npm run assets
$ npm start

Open http://127.0.0.1:4173/ and http://127.0.0.1:4173/_manage/. The editor is available through loopback in development. It saves drafts, publishes to the local preview, and restores a prior publication.

Run `npm run check`, `npm test` and `npm run test:browser` to repeat the CI checks. The browser tests use Chrome or Chromium for clicks and taps on article previews. Set `CHROME_PATH` if the executable is in a nonstandard location. With the full asset bundle installed, also run `npm run check -- --media`.

## Editing on the canvas

Click a question or answer to edit it. Use the chevron to expand a question. Select a category to switch to it, then click it again to rename it. Use **Drag**, **Earlier** or **Later** to change the order. The homepage list has its own order. Manage membership in that list and add or remove questions under **Site design → Frequently asked questions**.

Click the announcement, donation button label, logo, navigation items, social icons, featured videos or event photos to edit shared content. **Save shared draft** updates the editor preview. Use the main **Publish** button to review and include saved shared changes, or publish the shared draft alone under **More → Site design → Publish site settings**. Edit the GoFundMe and Cash App destinations on **Donate**. Publishing that page also updates the FAQ links. A saved shared GoFundMe destination remains the default until the Donate link is edited. Existing article category selections, including an empty selection, override the template categories.

Editing an automatic navigation link creates a custom menu. Under **Site design**, drag links or use the up and down buttons to reorder them. Turn off **Use a custom menu** to resume automatic page links.

Page changes use the page's **Save** and **Publish** buttons. Select an image to replace, crop or describe it. Select a link to edit its destination. Click a team portrait to open that member. Click the title, cover or summary on a blog card to edit the article itself.

Use **Ctrl+S** or **Cmd+S** to save a draft. When switching pages with unsaved edits, choose whether to save, discard or stay. Use **Alt+F10** to focus the selection tools, **Escape** to cancel editing, and **Ctrl+Z** or **Ctrl+Shift+Z** for undo and redo. Undoing a shared change updates the draft. Publishing remains a separate action.

### Public pages, impact and downloads

Edit Donate, Nonprofit Transparency and Anthony Bongiovanni in the page picker. The downloadable nonprofit summary follows the published transparency sections. The biography link follows Anthony’s team record when volunteers are reordered. Its label is in the team editor. Footer links and the labels for the next event, impact and event photos are under **Site design**.

The homepage uses the same cached public Portal feed as Events. Only a future start qualifies for the next event. The recap count combines the original archive with completed Portal events that have public recaps, matching by title and local date. If the feed is unavailable, the homepage shows the archived count with a plus sign as a lower bound. The editor keeps a placeholder for the event so it can still be repositioned. The other two figures are historical. Edit them and their source links together on the homepage.

On Event Galleries, select a photo to associate its album with the number in a public Portal event URL. This links the recap and detail page after a recap is published. The five original matches use the album names on the archived events. Article settings supply dates and categories across the blog and Recent Posts.

The Media download link and surrounding copy are editable on the canvas. The packaged ZIP in content/tmc-press-kit.zip contains a dated fact sheet and the original website logo and icon, verified against content/media.json. Replace the archive when issuing a new edition or point the link at a replacement download.

## Importing and delivering media

Restore the local public-assets archive beside the repository and run npm run assets to verify original media hashes and generate responsive image variants. Production releases use a staged local media bundle. No external source downloads are required.

The normalized HTML and CSS retain the original component identifiers and responsive layout. Script and app markup are filtered during import. Presentation styles derive from the original site. The custom population of the FAQ, forms, gallery, team, videos, and portal events is maintained in src/widgets.mjs. The original 1023px breakpoint is preserved and the editor supports an additional mobile override at 600px.

## Editor and publishing

The portal checks its existing session and administrator role before forwarding management traffic over loopback. Set the same randomly generated service key (at least 32 characters) as TMC_WEBSITE_EDITOR_KEY on both services. Production uses loopback port 4174. Set TMC_WEBSITE_MANAGED=true on the website. The administrator menu becomes usable only after the portal verifies the authenticated editor readiness response. The editor serves protected draft frames with the same renderer as the public site. Editors can create or duplicate pages and articles, set visibility and navigation, move slugs with redirects, preview drafts, and restore publications. Manage shared navigation and appearance in Site appearance. The media library includes the imported assets, validated image, H.264 MP4 and WOFF2 uploads, image variants, and archival of unreferenced uploads. The canvas supports section sorting, supported nested blocks, numeric and visual sizing, and desktop, tablet, and mobile overrides.

Saving never advances the publication pointer. Publishing snapshots the selected page and explicitly approved shared settings in a single SQLite transaction. Unchanged documents do not create a revision; other page and article drafts remain unpublished. Conflicting versions return 409. History and export require administrator access. The data store requires a private directory, and backups must exclude public web access.

### Editor workspace

Use the tools rail to switch between layers, pages, insertion, media, site design and publication history. Fit shows the full canvas width while keeping the selected device's layout width. The width field tests exact widths between 320 and 1920 pixels. The two panels can collapse independently.

Search for layers by name or type. Expand groups, rename a layer, or lock it to prevent accidental canvas edits. Layer names and locks belong to the editor. Visibility and styling changes use the selected viewport. Desktop sets the base style, tablet overrides apply through 1023 pixels, and mobile overrides apply through 600 pixels.

### Selection, placement and reusable sections

Shift-click layers or use **Select multiple layers** for touch and keyboard selection. The inspector can align edges or centers and distribute three or more layers evenly. Drag the move handle to see alignment guides. Turn snapping off in Properties or hold Alt while dragging to bypass it for that move. Dragging and alignment apply to the current viewport, with narrower layouts preserved. Arrow keys nudge the selected layers. Managed sibling elements can be grouped, nested and ungrouped. Imported grids retain their existing structure and can be moved or aligned without regrouping the imported markup.

Use **Actions** to duplicate or copy a section, and **Paste copied section** in Insert to paste it on another page. A copied imported section keeps its responsive rules, internal markup, and migrated widgets. Copies get their own HTML and editor identifiers, including accessible label and widget references. Copying an imported leaf into a managed section is available for supported text, links and media. To paste an ordinary element, first select a managed section on the destination page. **Copy appearance** copies the current viewport's style overrides.

**Save selected section** makes a shared template available to other administrators immediately. Inserting a template creates an independent copy in the current draft. Old browser templates remain available and can be shared by inserting them and saving them again. Removing a shared template leaves prior copies intact. The shared library is private, included in the SQLite backup and content export, and capped at 40 templates.

### Media, type and interactive blocks

The media library supports multiple uploads, filtering, selecting visible uploads, and batch archival or restoration of up to 100 files. Archival is blocked if a draft, retained publication or shared template uses an asset. Cropping uses four drag handles and keyboard-operable sliders. The original is retained, and a separate optimized derivative serves the crop with responsive variants. Focal-point changes use the current device's appearance overrides.

Upload a licensed single-font WOFF2 file under 2 MB to use it in responsive typography or the shared heading and body settings. Newly uploaded fonts stay private until referenced by a publication. In Design, set typography presets for headings, body text, buttons and links. Use **Format selected text** for mixed emphasis and safe links.

Gallery display supports grids and carousels, image ratios, gaps, lightboxes, original-file links and optional autoplay. Carousels have keyboard navigation and a pause control. Motion controls provide entrance effects on load or scroll, hover transitions and an optional delay. Reduced-motion preferences suppress entrance effects and pause autoplay by default. Use **Pin to viewport** for fixed placement or choose Sticky in the responsive inspector.

Insert a popup with an opening button, optional action link, and a click, delay or scroll trigger. A page shows at most one automatic popup per visit and remembers that popup in session storage where available. The editor preview opens the popup with its button. Native dialogs provide Escape dismissal and restore focus.

### Shared layouts and custom forms

Design lets an administrator replace either shared region with a custom layout. Add, remove or reorder logo, navigation, social links, images, text and action links. Choose horizontal or vertical arrangement, mobile wrapping or stacking, alignment, width, spacing and colors. Sticky header is independent of the custom layout. The original layouts stay in place unless selected for replacement. Logo, navigation, social destinations and the rest of Design use one protected draft and a separate site-wide publication.

Insert a Form block to configure and reorder fields, select required answers, set explicit consent language, and choose an inbox or inbox-plus-notification destination. Submissions validate against the published form definition, use the site's Turnstile configuration in production, and remain separate from existing applications, contact and newsletter records. Email notifications use the existing configured contact recipient and idempotent delivery queue. Administrators can read form submissions in **History → Form submissions**. Preview tests use fixture intake. Production requires the site's existing contact and Turnstile configuration. Treat form submissions and the underlying SQLite backups as private data.

The portal companion routes are required for the new editor modules, template and crop calls, custom-form inbox and uploaded fonts. Review the website and portal changes together. The portal repository automatically deploys the latest open pull request to its shared preview, including drafts. Review the closed companion PR or branch without reopening it until a shared-preview deployment is approved.

For the isolated shared portal preview, the example ops/tmc-website-editor-preview.service.example uses a Unix socket with no network connections. It needs a dedicated tmc-website-editor-preview service user, the existing tmc-preview-app group, a root-readable environment file containing a new fixture-only service key, and its own empty state directory. Matching TMC_WEBSITE_EDITOR_SOCKET_PATH and TMC_WEBSITE_EDITOR_KEY settings in the preview portal enable authenticated forwarding. Do not reuse the production or SSH-only preview key or database. Before enabling the shared preview integration, verify that administrator access succeeds, member access is denied, and changes reach only the fixture database.

## Private Oracle preview and rollback

The preview unit is separate from the portal and binds to 127.0.0.1:4173 with resource limits. It uses its own state directory. Check /health and X-Robots-Tag before enabling access. Access the private listener through an authenticated SSH tunnel such as ssh -N -L 4180:127.0.0.1:4173 ubuntu@portal-origin.themoralcoalition.org with the approved SSH identity. Browse http://127.0.0.1:4180/. If a reverse proxy is later approved, set a preview password and verify HTTP authentication and noindex before pointing external DNS at it. Inspect existing Caddy configuration before adding a separate site stanza.

To release, stage an immutable directory under /opt/tmc-website-preview/releases with the tracked source, a matching asset bundle, and npm ci --omit=dev --ignore-scripts. Repoint /opt/tmc-website-preview/current by atomically replacing its symlink, then restart only tmc-website-preview.service. Roll back by pointing the symlink at the previous compatible release and restarting the website preview unit. Stop the preview with systemctl stop tmc-website-preview. Database restoration is independent. Use node ops/backup.mjs SOURCE NEW_DESTINATION to make an online SQLite backup and verify its integrity. Restore into a private test path and run the service at another port to verify content before replacing a persistent database. The private preview backup and probe units in ops/ schedule a verified encrypted Google Drive backup and a localhost health check. Deploy ops/offsite-backup.mjs with the website-capable scripts/ops/backup-drive.cjs from the matching portal integration release into /opt/tmc-website-backup. Use the TMC owner Drive folder, systemd Drive credentials, and the TMC recovery public key. The optional archive configured by TMC_BACKUP_MEDIA_ARCHIVE must match the release assets and contain the media/ directory. The backup includes the online SQLite snapshot, editable uploads and their variants, optional environment configuration, service configuration, and matching packaged media archive. Private chunks are reused by recovery key and content. The production unit reads its website-specific public key and fingerprint from /etc/tmc-backup/website-recovery. Set the two matching environment paths for the preview backup separately from portal backups. Retention expires website manifests only within the current recipient generation after 15 days. Legacy manifests, earlier key generations and their chunks are preserved.

Read the latest preview snapshot ID from /var/lib/tmc-website-preview-backup/latest.json. In an isolated recovery environment with the authorized Drive credential and the matching recovery key already available in a private GPG home, use the backup script's restore command with that ID and a new, nonexistent directory. Set TMC_BACKUP_GPG_HOME to the private GPG home. The restore verifies ciphertext, the plaintext chunks, and the recovered SQLite database. Inspect the restored configuration privately. Extract bundled-media.tar into the matching release's public/ directory and configure the recovered database and uploads beside each other. Start a separate loopback instance and check published pages, drafts, publishing history, media and service configuration before using a recovered snapshot. The timer normally limits potential lost changes to about three hours plus scheduling and transfer time.

## Frontend source and visual review

Public layouts use local HTML templates and stylesheets. Interactive components use scoped styles and standard browser APIs. Event repeaters populate local partials with current portal data.

The checked-in image-fit, crop and interaction presentation data is maintained locally. The browser respects reduced motion. The original signup country flags retain their license alongside the local assets.

For visual reviews, wait for the widgets and fonts to load, then capture full pages at the same viewport dimensions and compare open and closed states separately. Keep the capture set separate from deployments. Match cross-page styles and line counts as well as comparing screenshots.

## Production prerequisites

Production contact intake requires the existing Resend account and a domain-appropriate Turnstile site and secret. Set TMC_CONTACT_SITE_KEY, TMC_CONTACT_SECRET, TMC_CONTACT_RESEND_KEY, TMC_CONTACT_FROM, and TMC_CONTACT_TO after verifying the approved destination and testing with isolated provider credentials. Transactional contact delivery is independent of newsletter reconciliation. Enable TMC_CONTACT_DELIVERY_ENABLED only with the approved production sender and Turnstile credentials. While it is off, production contact intake returns unavailable to avoid accepting messages the organization cannot receive. Membership uses the existing portal endpoint and existing primary-site origin policy. The portal's independent newsletter mode is gated by TMC_WEBSITE_CONTACTS_MODE=portal. Reconcile Wix contacts, verification, opt-in, unsubscribe and suppression history before enabling it. The verified-consent table does not send campaigns. Contact notifications retry automatically for up to 23 hours from receipt. Operators need to reconcile unnotified submissions after that window against the provider's delivery history before retrying manually.

Preserve historical submission, payment, invoice and contact records without introducing personal data into preview. Preserve and verify DNS and email records before nameserver changes. Domain renewal and hosted donation processing are separate from website releases.


## GA4 and optional analytics

The canonical HTTPS production website uses Google's browser tag on the existing stream G-ZEL3RRECJP. Set TMC_GA4_ENABLED=true after verifying the web stream uses the controls below. Preview, development, private/unlisted pages and portal pages never load the tag. For ordinary browsing on a reliably classified U.S. connection, measurement starts automatically with no consent prompt and the Privacy Policy offers an opt-out. Other identified connections get an inline choice before the Google tag can load. Visitors whose location is unknown can opt in on the Privacy Policy page. Global Privacy Control and an explicit opt-out take precedence. The membership page and the related membership and newsletter outcome events always require an explicit opt-in. Google processes the connection address for standard geographic reports and says GA4 does not log or store IP addresses. On eligible pages the tag also registers the Google Ads destination AW-18654893410. On ordinary public pages with analytics allowed, advertising storage and advertising measurement user-data consent are granted for non-personalized Google Ads attribution. Advertising personalization and Google signals remain disabled everywhere. The membership application and signed verification frame always deny advertising consent, even if analytics was explicitly allowed. The existing choice offers measurement, analytics only, or all measurement off, without creating a new popup. Previous analytics-only cookies remain analytics-only outside reliably verified U.S. traffic; U.S. measurement follows its existing automatic opt-out rules. Choices use the existing secure cookie: legacy analytics-only grants stay analytics-only outside verified U.S. traffic; new measurement permission is saved distinctly. Withdrawal denies analytics and advertising consent, prevents future explicit site events, and removes accessible first-party GA4 and Google Ads cookies. Browser- or third-party-controlled cookies are not directly removable by the site. The site rechecks consent when returning to a tab and pauses measurement while that check is pending or unavailable.

The Caddy example adds X-TMC-Geo-Client-IP by overwriting any submitted value with the direct peer address. The app requires it to agree with the trusted request address and does not use it when a forwarding edge is indicated. Remove this header before adding any unverified intermediary. Run node ops/refresh-country-db.mjs to prepare the locally read country database. Use the example geolocation service and timer to refresh it at launch. The browser receives only the consent outcome. The server does not send addresses to the database vendor. If the file is unavailable, invalid, older than 62 days or has no match, consent stays off by default. IP geolocation is approximate, especially for VPNs. Data attribution https://db-ip.com/db/lite.php

Before enabling the tag, use GA4 Admin → Data streams → the existing stream. Keep the Enhanced measurement bundle off. The browser explicitly sends one GA4 page_view, a bounded scroll-depth event, and selected success events. On eligible ordinary pages the Ads destination has its own page hit for tag verification; this is not a conversion. The application page and signed verification frame use GA4 only. Turn on email data redaction. Keep automatic form collection and user-provided data collection off, and verify that only the intended Google Ads account is linked. No Measurement Protocol credential is used.

Standard geography, traffic, device, browser, operating system, engagement, session and individual page dimensions are available for consenting visits. Common public routes use their normal path. Article, category and editable content use stable report paths to keep authored slugs and titles out of analytics. To look up a report path, inspect the page's analytics.js tag and its data-ga-path attribute. Configure TMC_GA4_CAMPAIGNS as a comma-separated list of public campaign labels. The browser accepts only those labels and known traffic source and medium values. Validated Google Ads click identifiers and metadata are accepted but excluded from the explicit GA4 page URL; on ordinary public pages with measurement allowed, the Ads destination receives the approved click identifiers for attribution. Other URL parameters are never forwarded to Ads. Visits with unknown, duplicate or malformed query parameters are skipped. Internal redirects retain only approved campaign parameters and, when redirecting to the application page, a correctly formatted referral code; external redirects do not forward these values. Unknown referrers and their original paths are excluded. The website keeps development, preview and admin URLs out of production measurement.

## Articles, search and site management

### Writing an article

Open **Articles** to search, filter, sort or create an article. Click its title to edit. The row menu includes saved-draft preview, the published page, scheduling, distribution and draft actions where available.

Click the title or body on the writing canvas to edit. Enter starts a paragraph and Shift+Enter adds a line break. Select text across the body to format it, or use **Select all text** or Ctrl+A/Cmd+A. Choose **Paragraph** from the style menu to turn selected headings into ordinary paragraphs while retaining inline formatting. Use **More formatting** for spacing and clear formatting.

Use **Add** or **Media** to insert content. Within a managed text block, media is placed at the cursor and the following text stays below it. **Details** holds article metadata. **Publishing** contains visibility, scheduling and distribution. SEO, title typography and element properties are available from **More**.

The article editor loads ProseMirror on demand. Drafts store validated text runs and paragraph settings. Scheduling uses the saved revision of the article and accepts the device time zone or UTC. Saving changed content or discarding the draft cancels its schedule. Saving the same draft again keeps its schedule. Manual publication consumes the schedule. Restoring an older publication pauses existing schedules for review. A scheduled publication updates one article in the current public snapshot and uses the usual RSS, sitemap and IndexNow pipeline.

The portal editor proxy provides the SEO overview, same-site redirects, link scans and form inbox. Manual redirects reference a published page by its stable identifier, so a later slug change keeps the manual destination current. Imported and automatic redirects retain precedence. SEO shows sitemap eligibility and metadata issues. Use the search engine's own tools for actual indexing status.

Production link scans run up to daily and can be requested in Website management. The scanner checks a bounded portion of external destinations per pass, rotates through the list, and keeps the most recent results. Local previews scan internal links only. A blocked request or transient network error is shown separately from an HTTP 404 or 410. External links with query parameters are checked with HEAD, and their parameters stay out of saved results. Scans do not request external destinations that resolve to private networks.

Visitors can share an article or an individual public event. Share providers follow the configured social links. Copy link is available with or without a supported share provider.

The Newsletter signup element sends consent to the updated portal through the existing loopback editor trust relationship. It uses the website's existing Turnstile credentials. Preview submissions simulate success without sending email or creating consent. The portal collects verified consent and can send campaigns about a saved article after it becomes public. The form inbox and its exports stay at authenticated management routes.

Schedules, manual redirects, read markers, automation signals and link scan records live in the existing SQLite file and are covered by the online database backup. Retaining the database on rollback preserves the added tables. Older releases ignore those tables and can still serve the last publication.

Contact events require a newly stored message. Donation tracking applies to the known GoFundMe link and measures clicks. The portal sends a short-lived signed receipt after email verification. The website consumes it once, honors the website's consent setting, and emits the eligible membership and newsletter events through its own Google tag. The portal verification page uses a hidden website frame and loads no tag. Verify the four key events in Realtime after approved production activation. In Google Ads, confirm the tag via Tag Assistant on a consenting ordinary page. Uncheck Include debug signal in the URL when connecting, because unapproved query parameters intentionally prevent analytics initialization. Confirm the imported contact event is the intended primary conversion. Do not count page hits as conversions. Consent restrictions, browser blocking, and delayed reporting can prevent immediate verification.

## Recovery without transferring the private key

Restore an older snapshot with its matching release before upgrading. If its
site settings use the retired object-shaped social links format, open and save
the social links settings in the pre-cleanup release
`ef9171a12e7fc0eb5e1e4b737adf221e795b76c9` and publish the converted settings
before moving to the current release. Preserve the original snapshot.

On the authenticated Oracle operations host, run the backup helper with the existing private Drive credential and folder environment. Use download-manifest SNAPSHOT_ID MANIFEST.gpg to download and verify the encrypted manifest. Copy only MANIFEST.gpg to the recovery workstation. On that workstation, point TMC_BACKUP_GPG_HOME at the local private keyring and run plan MANIFEST.gpg CHUNKS.json. This file contains only Drive chunk IDs. Return CHUNKS.json to the Oracle operations host and run fetch-chunks CHUNKS.json ENCRYPTED_CHUNKS, using a new private directory. Copy the encrypted directory to the recovery workstation. Run restore-offline MANIFEST.gpg ENCRYPTED_CHUNKS NEW_DIRECTORY locally to verify every chunk and the database. Node 24 or newer and GPG are required on the recovery workstation. The private GPG key can stay there throughout. Avoid overwriting a working database.

For production, the website backup unit and timer examples use separate runtime state and a separate Drive manifest group. Prepare the matching bundled media archive, read back the first snapshot, and verify the owner-assisted restore before release. The production local probe checks service health, indexing, editor isolation, disk usage and snapshot freshness. The existing public status page should monitor canonical /health in production, with a separate approved notification test. The managed private preview stays on loopback.
