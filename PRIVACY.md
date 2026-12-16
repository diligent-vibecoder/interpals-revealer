# Privacy

Interpals Revealer processes personal data locally. On InterPals it reads account metadata, profile and photo links, avatar paths, usernames, visitor data, whether a biography contains text and which reply controls are present. It never requests a page or contacts a developer server. There is no telemetry.

The background script stores up to 500 observations in extension storage.session. Each contains the origin, private browsing flag, cookie store ID when exposed, lowercased account and target names, classification and times. Numeric profile IDs are compared as strings on the page. No photos, biographies, messages, credentials, page copies or navigation logs are saved. Username changes or reuse can make matches inaccurate.

Known observations expire after two hours and inconclusive ones after five minutes. Expired entries are pruned on cache access. Listing tabs hold matching names and expiry times in memory and refresh on navigation or focus. Storage failure leaves direct profile detection available.

Fully quit the browser or disable or remove the extension to clear session storage. Reload open pages to discard any remaining marks. See [Firefox session storage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/session) and [Chrome session storage](https://developer.chrome.com/docs/extensions/reference/api/storage#property-session). Firefox's required declaration is none because the extension transmits no data off the device.

Use GitHub Issues for general questions and [private reporting](SECURITY.md) for sensitive concerns.
