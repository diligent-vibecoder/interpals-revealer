# Interpals Revealer

![A red cross over a synthetic avatar](src/icons/48.png)

Experimental desktop extension for Firefox and Chrome. A red X over the main photo and Message link suggests that a profile may restrict messaging. Links remain usable. Unofficial and unaffiliated with InterPals, Mozilla or Google.

On a profile you open, the extension looks for contextual photo or About Me reply buttons. A Languages reply alone leaves the result unknown. If all three are missing on a recognized profile with a real photo, biography and Message link, it marks a possible restriction. Ordinary Message links alone do not establish availability. Layout changes and delayed content can cause mistakes.

Home visitors, Search, Discover and other matching cards can reuse observations from the same browser session. **An unmarked profile may simply be unseen or incomplete.** No positive badges appear. Return focus to a listing tab to refresh its observations.

## Try 0.5.1 locally

From the repository root with Python 3 and Node.js 24, run

```sh
python3 scripts/build.py
npm ci --ignore-scripts
npm test
```

Only Python is needed to package. The script validates both manifests and copies unchanged runtime files into dist/firefox and dist/chrome and versioned, unsigned ZIPs. No runtime npm dependencies. Disable older copies before testing.

- **Firefox 140+ desktop** — open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select `dist/firefox/manifest.json`. Temporary installs disappear on restart. Regular installation in stable Firefox requires Mozilla signing.
- **Chrome 120+ desktop** — open `chrome://extensions`, enable Developer mode, choose Load unpacked and select `dist/chrome`.

## Manual checks and release plan

1. In each browser check extension errors. During permitted normal browsing, compare a complete profile without contextual replies, one with replies and an incomplete profile. Check localized layouts and narrow windows. Only the first should have crosses. Check keyboard focus, accessible labels and pointer targeting without activating Message.
2. Return to a listing in another tab. Scroll a visitor carousel, check repeated cards, navigate back and check for stale or doubled crosses. Confirm no extension requests in developer tools. Check isolation after switching accounts and clearing the session.
3. Before any release, repeat offline tests, run `web-ext lint -s dist/firefox`, confirm the existing Gecko ID and review [Mozilla consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/), [source requirements](https://extensionworkshop.com/documentation/publish/source-code-submission/) and [Chrome policies](https://developer.chrome.com/docs/webstore/program-policies/policies). Review privacy disclosures, signing, synthetic screenshots and owner approval separately for each store.

[InterPals terms §7.8(s)](https://www.interpals.net/app/tos) prohibit automated use. This version removes the experimental 0.4.2 profile scanner. No automatic profile retrieval is planned without [explicit authorization](https://www.interpals.net/app/feedback). Recheck terms before release.

See [privacy](PRIVACY.md), [reporting](SECURITY.md), [contributing](CONTRIBUTING.md) and [CC0 1.0](LICENSE).
