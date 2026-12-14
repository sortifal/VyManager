# VyManager, SRT-B&W home edition

This fork of VyManager uses the SRT-B&W design system. It is set up for one
router at home (a homelab, Wi-Fi and a few PCs), with sign-in only through a
self-hosted identity provider using a YubiKey. Nothing from upstream is
removed. Security changes are listed in [SECURITY-HARDENING.md](SECURITY-HARDENING.md).

## What is different from upstream

- **Single router.** Run it in appliance mode (`VYMANAGER_MODE=appliance`).
  There is no Site Manager. Login goes straight to the dashboard of the one
  router.
- **OAuth only.** You sign in with Pocket ID (passkeys, so a YubiKey works).
  The email and password endpoints are switched off, not just hidden. Only
  members of one IdP group can sign in, and they are admins.
- **Home sidebar.** The sidebar shows Dashboard, Network (Interfaces, Wi-Fi,
  DHCP, DNS forwarding, dynamic DNS, static routes), Firewall (policies, port
  forwards, NAT, groups), WireGuard, Containers, Monitoring, Console, System,
  Administration and Settings. Everything else sits under "More". Search still
  finds every page.
- **Starter dashboard.** A new install opens with system info, live speed,
  interfaces, WireGuard peers and firewall hits.
- **Own images.** GitHub Actions builds and signs both images from this fork.
- **Look.** SRT-B&W: near-black and greys, square corners, hairlines, and
  colour only for status.

## 1. Run Pocket ID

Pocket ID is a small OIDC provider that only accepts passkeys. Run it in the
homelab, not on the router. It must be served over HTTPS, because browsers
only allow passkeys on secure origins.

1. Start Pocket ID behind your reverse proxy, e.g. at `https://id.home.example`.
   Open `https://id.home.example/setup` and register your YubiKey as the
   admin's passkey. Register a second key as a spare if you have one.
2. Under **Administration → User Groups**, create a group named
   `vymanager-admins` and add yourself.
3. Under **Administration → OIDC Clients**, add a client:
   - Name: `VyManager`
   - Callback URL: `https://vymanager.home.example/api/auth/oauth2/callback/pocket-id`
   - Allowed user groups: `vymanager-admins`. Pocket ID only sends the
     `groups` claim to clients that are allowed to read it.
4. Copy the client ID and client secret.

## 2. Put VyManager behind HTTPS

The frontend refuses to start in production on plain http. Its session
cookie gives full control of the router, so it must not cross the network in
clear text. Serve it through the same reverse proxy as Pocket ID:

- `https://vymanager.home.example` → router UI port (default 3000)
- `wss://vymanager.home.example:8443` (or a separate host name) → router port
  8000, for the live dashboard and console WebSocket

If you really want plain http on a trusted network, set
`AUTH_ALLOW_INSECURE_HTTP=true`. The installer and the frontend then warn
instead of refusing.

## 3. Get the images

GitHub Actions on this fork builds both images (amd64 and arm64) on every push
to `srt-bw-redesign`. The frontend build runs the sign-in and translation tests
first, so a failing test stops the image. Images are signed with cosign.

| Image | Tags |
| --- | --- |
| `ghcr.io/sortifal/vymanager-frontend` | `home` (latest build), `home-<commit>` (one exact build) |
| `ghcr.io/sortifal/vymanager-backend` | same |

Both images come from this fork. The backend carries the fail-closed
token-verification change, so do not mix in the upstream backend.

Two one-time settings on GitHub:

1. **Enable the two image workflows.** GitHub turns off workflows with a
   schedule on forks. In the repository's **Actions** tab, select **Docker
   Frontend container build**, click *Enable workflow*, and do the same for
   **Docker Backend Container Build**. The next push to `srt-bw-redesign`
   builds both. (The *Run workflow* button only appears once this branch is
   the default branch or merged into it.)
2. **Let the router pull the images.** After the first build, open each of
   the two packages (your profile → *Packages*) and check its visibility. If
   it is private, either set it to public in *Package settings*, or keep it
   private and give the router a read-only token (`read:packages`) as
   registry credentials for `ghcr.io`.

To pin an exact build instead of following `home`, use the `home-<commit>`
tag.

## 4. Install on the router

Export the settings, then run the installer as usual. It shows every `set`
command (with secrets redacted) and asks before committing.

```bash
export VYMANAGER_FRONTEND_IMAGE=ghcr.io/sortifal/vymanager-frontend:home
export VYMANAGER_BACKEND_IMAGE=ghcr.io/sortifal/vymanager-backend:home
export VYMANAGER_PUBLIC_URL=https://vymanager.home.example
export VYMANAGER_PUBLIC_WS_URL=wss://vymanager.home.example:8443

export AUTH_PASSWORD_LOGIN=false
export OIDC_PROVIDER_ID=pocket-id
export OIDC_DISPLAY_NAME="Pocket ID"
export OIDC_DISCOVERY_URL=https://id.home.example/.well-known/openid-configuration
export OIDC_CLIENT_ID=<client id>
export OIDC_CLIENT_SECRET=<client secret>
export OIDC_ADMIN_GROUP=vymanager-admins

vbash install-vyos.sh
```

The installer sets `VYMANAGER_MODE=appliance` itself. Open
`https://vymanager.home.example` and click **Sign in with Pocket ID**. The
first sign-in from the admin group creates your account. There is no
onboarding form.

Running VyManager with Docker on a homelab box instead works the same way. Use
the upstream `docker-compose.yml`, swap in both images, and put the
variables above on the frontend service. Put `VYMANAGER_MODE=appliance` and
the `VYMANAGER_APPLIANCE_*` variables on the backend.

## Sign-in settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTH_PASSWORD_LOGIN` | `true` | `false` removes email + password sign-in and onboarding. |
| `OIDC_PROVIDER_ID` | `pocket-id` | Slug in the callback URL. |
| `OIDC_DISPLAY_NAME` | `Pocket ID` | Button label. |
| `OIDC_DISCOVERY_URL` | none | Must be https and end in `/.well-known/openid-configuration`. |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | none | From the IdP. The secret is kept in memory only, never in the database. |
| `OIDC_SCOPES` | `openid email profile groups` | |
| `OIDC_GROUPS_CLAIM` | `groups` | |
| `OIDC_ADMIN_GROUP` | none | Required. Only this group can sign in. |
| `AUTH_SESSION_HOURS` | `12` | Session lifetime (1 to 168). |
| `AUTH_ALLOW_INSECURE_HTTP` | `false` | Accept a plain-http public URL. |

A wrong or incomplete setting stops sign-in entirely (fail closed) and logs
which variable is wrong. The provider set by these variables cannot be edited
in **Administration → Authentication**. Change the variables instead.

## If Pocket ID is down

VyManager has no password back door in this setup, by design. Manage the
router directly: connect over WireGuard and use SSH and the VyOS CLI. Keep
that path working:

- Keep at least one WireGuard peer and an SSH key that do not depend on Pocket ID.
- Register two YubiKeys in Pocket ID, so losing one does not lock you out.
- Never set `VYMANAGER_ALLOW_EMPTY_RESTORE`. With it on, anyone who can reach
  a freshly installed VyManager could restore a backup before you sign in.

## Wi-Fi

The Wi-Fi link opens the router's own wireless interfaces. If your Wi-Fi comes
from a separate access point plugged into the router, that page will be empty.
The access point then shows up as a normal LAN client under DHCP.
