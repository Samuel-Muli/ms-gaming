# MS Gaming security and admin review

13 December 2026 · Local source review and isolated tests

## Action for the owner

An older version of the root environment example from 29 June 2026 contains a value that appears to be a **Clerk development secret**. It is in the history reachable from the fetched main branch. The current project templates are blank. The historical value was never used or tested. Its current validity and any prior use are unknown.

In the affected development instance, check whether the old key has already been retired. If still active, create a replacement in the [Clerk dashboard](https://dashboard.clerk.com/), set `CLERK_SECRET_KEY` on affected servers, redeploy and verify account access, then delete the exposed key. Review staff roles and available account activity for unexpected changes. See [Clerk's key rotation guide](https://clerk.com/docs/guides/secure/rotate-api-keys). No keys were rotated or Git history rewritten during this review.

## What caused the confusing errors

The previous API assigned a user ID before the profile lookup finished. A failed lookup could leave a signed-in user with guest permissions. A later staff check returned 403 and the browser hid the original reason. This is a reproducible code path. The deployed Clerk configuration and logs were unavailable, so the cause of any particular live response is unconfirmed.

The API now sets identity and privileges together after a verified session and profile lookup. The navbar and staff panel use the same account endpoint. Session errors, insufficient permissions, throttling, conflicting edits and provider failures each have a separate response. A role change is checked against the role the editor saw and the provider's response is verified.

The directory fetches 15 users at a time, preloads the first page alongside the dashboard totals, and searches the full directory after a short pause in typing. Overlapping profile lookups share one in-flight request. Completed lookups do not authorize subsequent requests. Live response times still depend on Clerk, the server and the network.

## The 14 checks

| # | Concern | Finding and coverage |
| --- | --- | --- |
| 1 | Opening the admin URL | Guest and member views were blocked in the browser. API tests confirmed signed-out users cannot read the directory and members and moderators cannot manage users. The hidden path is only a navigation setting. |
| 2 | Changing an object ID | Fixed missing ownership checks on upload cancellation. Only the owner can attach or cancel an unused upload. Post, comment and reply actions verify their target and permissions. Article comments have a separate deletion route scoped to the article and comment. |
| 3 | API keys in the browser | The browser needs Clerk's publishable key. MongoDB credentials and the Clerk secret stay on the server. The Vite configuration rejects common private settings. The reviewed browser build contained no matches for the private credential patterns checked. |
| 4 | Changing a price | There is no checkout or authoritative sale price in this application. Prices in editorial articles are informational. |
| 5 | Ordering a negative quantity | No cart, inventory or order endpoint exists. |
| 6 | Faking a payment | No payment handler, webhook or paid entitlement exists. |
| 7 | Repeated reward redemption | Passes, events and prizes are editorial coverage. The application has no reward redemption endpoint. Separately, repeating the same like request was tested and counted once. |
| 8 | Becoming an admin at signup | Only an allowed role from the verified server-side Clerk profile is honored. Unknown roles default to Member. A test confirmed that user-controlled signup metadata did not grant staff access. Self-edits and edits to protected Super Admin accounts are blocked. |
| 9 | Guessing a login code | Clerk handles sign-in. This app has no local code-verification endpoint. Check the affected instance's [sign-in protections](https://clerk.com/docs/guides/protect/sign-in-security/overview), [rate limits](https://clerk.com/docs/guides/how-clerk-works/system-limits) and staff MFA settings. Live settings and code attempts were outside the local tests. |
| 10 | Prompt injection | No AI assistant, model call or agent with access to app data was found in this code. |
| 11 | Scripts in usernames | The reviewed React views render user names, role notes and discussions as text. No raw HTML insertion was found for these fields. The API accepts bounded text for posts and comments. Uploaded responses have their own restrictive content policy. |
| 12 | Disguised photo uploads | Image files are decoded, checked against the declared type and re-encoded. Files receive server-generated names. Video uploads are allowed separately and must have a recognized container, video track and valid duration. Invalid image data, a type mismatch, a valid PNG and an MP4 were checked. File validation is not malware scanning. |
| 13 | Environment files in Git | The review covered 41 locally available commits. No real environment file path was found. One historical example matched a likely development secret. See the owner action above. Ignore rules now cover environment variants and key files, and automated tests check that example keys are blank. |
| 14 | Querying MongoDB | Routes build database queries and updates from permitted fields. Record IDs, category values, pagination, role changes and media references are checked. Catalog search escapes regular-expression characters. MongoDB network access and production database permissions still need verification by the operator. |

## Verification

- All 19 Node tests passed. A clean dependency install and the production build succeeded. Both npm dependency audits returned zero known vulnerabilities at the time checked.
- An isolated MongoDB 7 instance loaded all 53 catalog entries. Production startup, index creation, public routes, anonymous API checks and the sitemap passed.
- Chromium tests used simulated Clerk identities and a local API. They covered staff navigation, pagination, directory search, role changes, both refresh buttons, provider outage and retry, media posting, likes, replies and deletions. The homepage preview uses the signed-out state.
- Eleven pages were checked at widths of 320, 390, 768, 1101 and 1440 pixels. A separate CSS check exercised both themes and reduced motion. External image requests were blocked during browser testing. Remote image availability and live Clerk sign-in remain unverified.

## Deployment boundaries

Keep the API and web client on matching releases, set the correct HTTPS origins, use persistent media storage and check the permissions of the MongoDB account. The API rate counters and overlapping role-edit guard run in one server process. A deployment with multiple replicas needs shared coordination for equivalent limits. Review abandoned uploads periodically. The local checks do not establish the security of a live deployment.

See [README.md](README.md) for setup, the role matrix, the article sync warning and error guidance.
