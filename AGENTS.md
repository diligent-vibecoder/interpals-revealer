# Interpals Revealer maintainer guide

This is an experimental, unofficial, CC0-1.0 desktop browser extension. Keep changes small, auditable and focused on visual messaging restrictions. Read README.md and PRIVACY.md before changing behavior.

## Goal

Help people spot likely messaging restrictions at a glance while browsing InterPals. The automatic branch checks visible cards without opening profile pages or sending messages.

## Strategy

1. Match the username on a visible card to a unique user ID (UID) in the page’s search or visitor data. If a visitor card has only a username, look it up through an exact username search. Keep UIDs as strings to preserve every digit. Skip ambiguous matches.
2. Show a yellow outline while checking. Use the signed-in session to request the message composer with the verified UID. Do not follow redirects. Opening the composer may create an empty conversation.
3. Show a red X when the composer returns HTTP 200, the signed-in account matches, and the page explicitly says the recipient’s privacy settings prevent contact. Leave redirects and unclear results unmarked. An unmarked card never guarantees permission to message.

On a profile you open, the extension matches the canonical username and checks that the photo and Message links share a UID. It uses that UID for the same composer check, reusing recent results. The extension never fetches the profile itself. Local reply controls provide a fallback when a direct check is unavailable.

## Development

Use Node 24 and Python 3. Run npm ci --ignore-scripts, npm test and python3 scripts/build.py. Check both runtime scripts with node --check. Run web-ext lint -s dist/firefox when available. The author can authorize Mozilla updates from this branch. Review changes in data transmission and disclose automatic checks in the listing. Keep artifacts in ignored dist/. Never commit browser profiles, archives, real site captures, account details or secrets. Use only synthetic fixtures.

Update both manifest versions, README.md, CHANGELOG.md and privacy documentation together as appropriate. Review the staged diff and package contents. Do not tag, sign, publish store builds, incur fees or accept agreements without explicit authorization.
