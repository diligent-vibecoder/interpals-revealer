# Interpals Revealer 0.6.1 — experimental automatic branch

**This branch automatically searches visible usernames by default using your signed-in InterPals session.** Searches may change session filters. Optional profile requests may register visits. [InterPals terms §7.8(s)](https://www.interpals.net/app/tos) prohibit automated use and your account could be restricted. No service authorization has been verified. Obtain [permission](https://www.interpals.net/app/feedback) before use or distribution. For passive operation use [main](https://github.com/diligent-vibecoder/interpals-revealer/tree/main).

## Reading listing photos

A thin yellow line means unchecked or inconclusive. Cards can stay yellow if checks stop. Green means the selected checks passed, or a cached profile showed reply controls in passive mode. In Search only, green means found in search. Green never guarantees messaging permission.

All modes show a red X for a cached likely profile restriction, including one observed on a profile you opened.

Choose a listing mode in extension options and reload open tabs. The setting lasts for this browser session.

- **Search only (default)** requests the first page of username results without resetting or supplying other filters. An exact “Can't find @username” heading or the same text beside the matching empty-results explanation earns an X even when preferences explain the exclusion.
- **Profile only** checks for missing contextual replies. An X suggests a messaging restriction.
- **Search and profile** checks the profile first, then searches within one request budget. Either can mark a card. Search exclusion takes precedence in the accessible label.
- **Passive** makes no automatic requests and reuses observations from profiles you open.

On a profile you open, the main photo and Message button always use the reply heuristic. Search exclusion does not establish a messaging restriction. An unmarked card never guarantees permission.

Search navigation and form changes on the search page clear scoped search observations. Other tabs refresh on focus. Silent server-side changes can leave results stale. The site may ignore a username query or remember it. Visit logging and filter behavior have not been verified.

On supported listings, the extension checks visible cards progressively, with up to 30 requests per route, one outstanding per tab and a 1.8-second interval between claims across tabs. Checks time out after 12 seconds. Unexpected responses stop further automatic checks in that document. The extension never requests the compose endpoint or sends messages.

## Offline development

Use Node.js 24 and Python 3. Run these commands from the branch root.

```sh
npm ci --ignore-scripts
npm test
python3 scripts/build.py
```

Tests use synthetic data and mocked requests. Runtime files are copied unchanged into dist/firefox and dist/chrome and unsigned ZIPs. Both branches share the same Firefox ID. Do not load both versions together. No live validation or store approval. This project is unofficial and unaffiliated with InterPals, Mozilla or Google.

See [privacy](PRIVACY.md), [reporting](SECURITY.md), [contributing](CONTRIBUTING.md) and [CC0 1.0](LICENSE).
