# Interpals Revealer 0.10.2 — experimental automatic branch

**This branch checks visible cards and profiles you open using your signed-in session without requesting profile pages.** InterPals may log requests or create empty conversations. Server-side visit tracking is unknown. [InterPals terms §7.8(s)](https://www.interpals.net/app/tos) prohibit automated use and your account could be restricted. No service authorization has been verified. Contact [InterPals](https://www.interpals.net/app/feedback) about permission before use. For passive operation use [main](https://github.com/diligent-vibecoder/interpals-revealer/tree/main).

## Reading the markers

- A yellow outline means a check is in progress.
- A red X on a listing indicates a likely messaging restriction. Automatic checks require an HTTP 200 response with a matching viewer and the explicit English contact privacy warning. A 200 alone is insufficient.
- Unmarked cards include unchecked, available and inconclusive results. Manual redirects hide the destination, so they remain inconclusive. An unmarked card never guarantees permission.

The extension matches visible usernames to string IDs in embedded search or visitor data. On other listings, including username-only visitor cards, it can request an exact username search. Missing or ambiguous matches remain unmarked. It requests the composer with the verified UID without following redirects, submitting forms or sending messages.

On a profile you open, the extension matches the canonical username and checks that the photo and Message links share a UID. It uses that UID for the same composer check, reusing recent results. The extension never fetches the profile itself. Local reply controls provide a fallback when a direct check is unavailable.

Each route allows up to 30 requests including searches, one outstanding per tab and a shared delay across tabs. Each request times out after 12 seconds. Unexpected responses stop further automatic checks in that document. Filter console warnings for `[Revealer]`. Disable the extension and reload tabs to stop checks.

## Check speed

Click the extension toolbar icon to choose a minimum interval between request starts across tabs. Choose 2.2 seconds, 1.51 seconds (default) or 1 second. A pending wait finishes at its original time. Username searches and composer requests each use a slot. Faster checks may increase the risk of rate limits and account restrictions. No interval guarantees safety.

## Photo controls

On a photo page, use the lower-right arrows to open the displayed image in a new tab (↗) or download it (↓). Downloads follow your browser settings. The downloads permission allows saving images from the separate InterPals image host.

## Offline development

Use Node.js 24 and Python 3. Run these commands from the branch root.

```sh
npm ci --ignore-scripts
npm test
python3 scripts/build.py
```

Tests use synthetic data and mocked requests. Runtime files are copied unchanged into dist/firefox and dist/chrome and unsigned ZIPs. Both branches share the same Firefox ID. Do not load both versions together. This version has been tested offline only. This project is unofficial and unaffiliated with InterPals, Mozilla or Google.

See [privacy](PRIVACY.md), [reporting](SECURITY.md), [contributing](CONTRIBUTING.md) and [CC0 1.0](LICENSE).
