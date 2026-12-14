# MS Gaming

MS Gaming is a PUBG Mobile community and editorial site by **【M。S】**. It includes 53 articles and guides, a calendar, gaming hardware comparisons, bookmarks, a discussion forum and staff tools. The game interface uses a dark default, an optional light theme, responsive illustrations, keyboard controls and reduced motion.

**Upgrading an existing installation?** Keep your own environment settings, MongoDB data and uploads. Install the dependencies from the new lockfiles, check the keys and origins below, rebuild the client and restart the API together. The admin fixes work independently of the article sync.

Read [the security review](SECURITY-REVIEW.md) before deployment. It includes a historical credential finding that needs attention from the Clerk account owner.

## Requirements

- Node.js 20.19 or newer. The release was tested with Node.js 24.
- MongoDB. The local verification used MongoDB 7 and a separate test database.
- A [Clerk instance](https://dashboard.clerk.com/) for sign-in. Keep development and production instances separate.

## Local setup

1. From the project root, install both dependency sets.

   ```sh
   npm ci
   npm ci --prefix client
   ```

2. For a fresh installation, copy `.env.example` to `.env` and `client/.env.example` to `client/.env`. Keep an existing installation's real settings. A deployment platform can supply the settings through environment variables instead.

   | Setting | Location | Value |
   | --- | --- | --- |
   | `MONGODB_URI` | Server only | MongoDB connection string. This project selects the `ms_gaming` database. |
   | `CLERK_SECRET_KEY` | Server only | Active secret from the correct Clerk instance. |
   | `CLERK_PUBLISHABLE_KEY` | Server | Publishable key for that same instance. The existing server variable `VITE_CLERK_PUBLISHABLE_KEY` is also supported as a fallback. |
   | `VITE_CLERK_PUBLISHABLE_KEY` | Client build | The same publishable key that the server uses. Never put a secret here. |
   | `SITE_URL` | Server | Full site origin such as `http://localhost:3000` for development. This also supplies sitemap URLs. |
   | `CORS_ORIGIN` | Server | Comma-separated browser origins, each with the correct scheme and port. Replace local values in production. |
   | `VITE_ADMIN_PATH` | Client build | Optional route segment for the staff panel. The route is public. The server checks permissions. |
   | `PORT` | Server | Defaults to `8000`. The development proxy follows this setting. Reserve 3000 for Vite. |

3. Start MongoDB. For a **new or empty** catalog, run `npm run sync-content` once. Review the sync warning below before running it against any existing database.
4. Run `npm run dev`. Open [the local site](http://localhost:3000). Vite proxies API and upload requests to Express.

## Clean development startup

Run `npm run dev --silent` for a single ready line on a healthy start. Use `npm run dev` to keep the normal npm script heading. Errors and warnings stay visible in either mode.

MongoDB connects and prepares its indexes first. Express then starts listening on the API port. Only then does Vite accept requests on port 3000. A wait message appears if database setup takes more than three seconds. After a startup error, fix the reported issue and rerun the command. React edits still use hot reload. Editing a watched backend file restarts both listeners together.

The client still accepts LAN connections by default. Only the local URL appears in the startup summary. To limit Vite to your own computer, set `DEV_HOST=127.0.0.1` in the root environment. For LAN sign-in, include your real browser origin in `CORS_ORIGIN`.

### Checking a Clerk warning

Run `npm run check:clerk` from the project root. It checks the two publishable keys and the test or live environment. When those checks pass, it makes a read-only request to the official Clerk user-count endpoint with the configured server secret. It never prints keys, user records or the count.

- DNS, TLS or connection errors indicate where the request failed. Check the named network component first.
- HTTP 401 or 403 means the service responded. Check the currently active server key and API permissions in the correct Clerk instance.
- On a successful check, the backend can read the count. A specific user's session, role and ability to update another account still require their own verification.

Identical Clerk warnings print at most once per minute. Every affected caller still receives an error response. The app does not reuse a failed profile or grant access when the provider cannot verify a role.

## Staff access and troubleshooting

Sign in once to create the owner account. In Clerk, open the correct instance, then Users, then the trusted owner's **Public metadata**. Merge `{"role":"superadmin"}` into the existing object. Keep any other properties. Save and use **Refresh account**. The Admin navigation link appears after the server confirms the role.

| Account | Community | User directory | Available role changes |
| --- | --- | --- | --- |
| Member | Create posts and comments, manage own content | No | None |
| Moderator | Moderate discussions, article comments and pins | No | None |
| Admin | Moderator permissions | Search and page through users | Member to Moderator and back |
| Super Admin | Admin permissions | Search and page through users | Can also grant or remove Admin and grant Super Admin |

The panel protects all existing Super Admin accounts and blocks changes to your own role. A trusted owner can change protected accounts through Clerk. Keep role notes suitable for the recipient to read.

Open **Admin → Users**, find a player, and select the role badge to open the editor. The server checks the current role and the action before saving. A lock identifies protected accounts. The affected user can refresh from the navigation bar to see the new role.

| Response | What to check |
| --- | --- |
| 401 | The app retries an expired session once. If needed, sign in again and check that the exact browser origin and Clerk instance match. |
| 403 | Check the actor's saved public role and the target's protected status. A member or moderator cannot manage users. |
| 409 | Refresh the directory before making a new decision. Another edit was in progress or the role changed. |
| 429 | Wait briefly and retry. |
| 502 or timeout after saving | Refresh the list to confirm whether the write succeeded before trying again. |
| 503 | Check the active server secret, matching publishable key, provider availability and outbound connectivity. |

A client setting change requires a Vite restart in development or a new client build in production. Restart the API after changing server settings. If using a reverse proxy, forward the Authorization header and keep account responses out of shared caches.

## Content and media

The editorial source files live in `client/src/data`. Each entry needs a unique slug across `articles.js`, `phones.js`, `laptops.js` and `events.js`. Maintain ISO publication dates. Set `featured` for the highlighted latest-story badge. Optional local covers are mapped in `client/src/lib/artwork.js`. Topic filters include relevant calendar entries and preserve canonical event links.

**Sync warning**  The command `npm run sync-content` upserts all source entries by slug and deletes catalog records missing from those four files. Back up the catalog and reconcile any database-only stories before syncing an existing installation. No content sync is required just to change the interface or admin logic.

Store the `uploads` directory on persistent storage. A post may attach up to four images of 3 MB each or one video up to 40 MB and 45 seconds. Super Admin uploads have a 200 MB ceiling per file and no duration limit. New media ownership records go in `media_uploads`. Existing published files keep their original paths.

## Tests and production

```sh
npm test
npm run build
npm start
```

The build installs the client from its lockfile. The start command serves the compiled client and API from Express on Windows or Linux. Use real HTTPS origins and build-time public settings in production. Keep MongoDB credentials and Clerk secrets in the server environment only.

For the optional CSS checks, install Python Playwright and its Chromium browser, build the client, and run `python tests/css-smoke.py`. Set `CHROMIUM_PATH` if using a separate browser executable.

## Code map

- `server.js` connects MongoDB and creates indexes. `app.js` contains HTTP routes and middleware.
- `accounts.js` verifies Clerk sessions, reads authoritative roles and manages the directory.
- `community.js` validates post and comment fields. `media.js` handles file validation, ownership and deletion.
- `client/src/context/RoleProvider.jsx` supplies the account shared by the navigation bar, guards and staff panel.
- `client/src/game.css` and `client/public/art` contain the interface styling and local WebP illustrations.
- `tests` covers the account and content contracts. [Earlier interface notes](UX-UI-CHANGELOG.md) describe the previous release.

MS Gaming is an independent community site and is unaffiliated with Krafton.
