# VyManager, SRT-B&W home edition

This fork of VyManager uses the SRT-B&W design system and is set up for one
router at home: a homelab, Wi-Fi and a few PCs. Nothing from upstream is
removed. The fork only changes what you see first.

## What is different from upstream

- **Single router.** Run it in appliance mode (`VYMANAGER_MODE=appliance`).
  There is no Site Manager. Login goes straight to the dashboard of the one
  router.
- **Home sidebar.** The sidebar shows Dashboard, Network (Interfaces, Wi-Fi,
  DHCP, DNS forwarding, dynamic DNS, static routes), Firewall (policies, port
  forwards, NAT, groups), WireGuard, Containers, Monitoring, Console, System,
  Administration and Settings.
- **"More".** Everything else (BGP, OSPF, MPLS, IPsec, HAProxy, VRRP and the
  rest) sits under "More" at the bottom of the sidebar. Search still finds
  every page.
- **Starter dashboard.** A new install opens with system info, live speed,
  interface statistics, WireGuard peers and firewall hits. Pick the WAN
  interface for the speed card in edit mode. The layout is saved only when you
  save it.
- **Look.** SRT-B&W: near-black and greys, square corners, hairlines, and
  colour only for status. The SRT Dark and SRT Light themes replace the old
  Dark and Light themes.

## Running it on the router (on-box)

Only the frontend differs from upstream. The backend and database use the
upstream images.

1. Build the frontend image from this repository and push it to a registry
   the router can reach:

   ```bash
   docker build -f Dockerfile.frontend -t ghcr.io/<you>/vymanager-frontend:home .
   docker push ghcr.io/<you>/vymanager-frontend:home
   ```

2. On the router, point the installer at that image and run it as usual:

   ```bash
   export VYMANAGER_FRONTEND_IMAGE=ghcr.io/<you>/vymanager-frontend:home
   vbash install-vyos.sh
   ```

The installer sets `VYMANAGER_MODE=appliance` itself.

## Running it with Docker on a homelab box

Use the upstream `docker-compose.yml`. Replace the frontend image with your
build and add `VYMANAGER_MODE=appliance`, plus the `VYMANAGER_APPLIANCE_*`
variables, to the backend service. The variables are described in
`docs-site/docs/getting-started/environment-variables.md`.

## Wi-Fi

The Wi-Fi link opens the router's own wireless interfaces. If your Wi-Fi comes
from a separate access point plugged into the router, that page will be empty.
The access point then shows up as a normal LAN client under DHCP.
