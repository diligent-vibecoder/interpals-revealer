# Changes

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
