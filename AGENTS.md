# Interpals Revealer maintainer guide

This is an experimental, unofficial, CC0-1.0 desktop browser extension. Keep changes small, auditable and focused on visual messaging restrictions. Read README.md and PRIVACY.md before changing behavior.

## Runtime boundaries

- Maintain one readable vanilla JavaScript and CSS implementation in src/. No runtime dependencies, bundling, remote code, analytics or persistent data.
- This experimental branch includes automatic same-origin GET requests for visible cards using exact username searches and the message composer only. Keep main passive. Keep the scope, session isolation, timing and stop conditions intact. Never request profiles, follow redirects, send messages, click or submit controls, or execute remote scripts. No live automated tests. Require documented service authorization before live use or distribution.
- Keep available, restricted and unknown distinct. Only mark likely restrictions. Preserve layout, accessibility, clicks and existing controls. Treat missing evidence conservatively. Never infer permission from an unmarked card.
- Require an exact username and string UID match plus a verified composer privacy warning for automatic restrictions. On manually opened profiles require matching identity and a complete profile. Use semantic photo or about reply controls. Keep IDs as strings. Test localized and responsive markup, incomplete data, recycled cards, shared placeholders and route changes.
- Scope session observations by account, origin and browsing context. Keep the 500-entry bound, two-hour known lifetime and five-minute unknown lifetime. Validate background messages and serialize writes. Fail locally if storage is unavailable. Never log identities.
- Keep both MV3 manifests aligned, limited to the two InterPals HTTPS origins and storage. Preserve the Firefox ID unless the owner explicitly approves changing extension identity. Reassess Mozilla data declarations whenever data handling changes.

## Development

Use Node 24 and Python 3. Run npm ci --ignore-scripts, npm test and python3 scripts/build.py. Check both runtime scripts with node --check. Run web-ext lint -s dist/firefox when available. Do not publish installable releases from this branch. Keep artifacts in ignored dist/. Never commit browser profiles, archives, real site captures, account details or secrets. Use only synthetic fixtures.

Update both manifest versions, README.md, CHANGELOG.md and privacy documentation together as appropriate. Review the staged diff and package contents. Do not tag, sign, publish store builds, incur fees or accept agreements without explicit authorization.
