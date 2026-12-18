# Changes

## 0.10.2
- Remove the 0.5-second interval. Saved 0.5-second preferences now use the 1.51-second default.

## 0.10.1
- Set the default interval to 1.51 seconds. Offer 2.2, 1 and 0.5 seconds. Previously saved 3-second settings use 2.2 seconds and 1.8-second settings use the new default.

## 0.10.0
- Choose the request interval from the toolbar popup. Keep 1.8 seconds as the default and save the preference locally.

## 0.9.0
- Add open and download buttons to the photo viewer. Saving an image uses the new downloads permission.

## 0.8.1
- Check previously unchecked profiles when opened using matching photo and Message IDs. Show progress on the photo and Message link.

## 0.8.0 — experimental automatic branch
- Replace automatic profile visits with UID resolution and composer GETs. Show yellow while checking and a red X for verified privacy warnings. Leave redirects unmarked. No messages are submitted.

## 0.7.0 — experimental automatic branch
- Automatically visit visible profiles. Visits may be recorded. Remove username searches, mode selection and colored status lines. Only likely profile restrictions receive a red X.

## 0.6.7 — experimental automatic branch
- Check exact result rows even when the embedded username filter is blank. Missing rows alone cannot establish exclusion.

## 0.6.6 — experimental automatic branch
- Normalize @ prefixes and outer whitespace in search fields, disregard unrelated forms, and bypass the HTTP cache for searches. Show a temporary stop reason without names or URLs.

## 0.6.5 — experimental automatic branch
- Recognize displayed search cards immediately without repeating username searches. Keep cached profile restrictions and combined mode checks.

## 0.6.4 — experimental automatic branch
- Show unchecked or pending cards in purple and inconclusive checks in yellow. Mark verified empty username searches with a red X.

## 0.6.3 — experimental automatic branch
- Recognize exact matches in embedded search result rows before the page renders links. Empty or conflicting data cannot establish exclusion.

## 0.6.2 — experimental automatic branch
- Explain failed search and profile parsing in local console warnings without changing classifications or request behavior.

## 0.6.1 — experimental automatic branch
- Show thin yellow and green status lines and retain cached restriction marks across modes.
- Recognize corroborated empty results outside headings, check profiles first in combined mode and report check failures without identities.

## 0.6.0 — experimental automatic branch
- Default to username searches under existing preferences. Mark exact search exclusions independently of messaging restrictions.
- Add session options for search, profile, combined and passive listing checks. Keep separate observations and a shared request budget.

## 0.5.3 — experimental automatic branch
- Restore automatic checks for visible listing profiles with scoped session caching and shared request spacing. These requests may register visits. The main branch remains passive.

## 0.5.2 — experimental
- Ignore unlinked photo duplicates and recognize resolved thumbnail URLs. Keep conflicting linked identities unmarked.
- Allow direct detection with a verified viewer ID when the username is missing. Keep session sharing disabled in that case.

## 0.5.1 — experimental
- Recognize dotted usernames on profiles and cards. Ignore conversation dialog links and avoid marking profiles with a Languages reply.
- Remeasure only marked thumbnails during scrolling and skip visitor JSON parsing when avatars already have links.

## 0.5.0 — experimental
- Renamed to Interpals Revealer. Removed automatic profile retrieval and request leases.
- Added bounded session observations, origin and private-context isolation, localized main-photo support and stricter canonical matching.
- Added deterministic desktop builds, icons and offline checks.

## 0.4.2 — historical prototype
- Experimental background profile requests and session caching. Superseded by passive detection.
