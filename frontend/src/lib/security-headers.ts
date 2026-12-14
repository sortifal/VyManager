/**
 * Response headers added to every page and API response by proxy.ts.
 * next.config.ts already sets X-Frame-Options, nosniff and Referrer-Policy;
 * these need runtime values (the WebSocket origin, whether TLS is on), so
 * they are set per request instead of at build time.
 */

type Env = Record<string, string | undefined>;

/** Origins the browser may open WebSockets to besides this page's own. */
export function websocketOrigins(env: Env): string[] {
  const out = new Set<string>();
  for (const raw of [env.PUBLIC_WS_URL, env.NEXT_PUBLIC_WS_URL]) {
    const value = (raw ?? "").trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      const scheme = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
      out.add(`${scheme}//${url.host}`);
    } catch {
      /* ignore a malformed value rather than widen the policy */
    }
  }
  return [...out];
}

export function contentSecurityPolicy(opts: { production: boolean; wsOrigins: string[] }): string {
  const scriptSrc = ["'self'", "'unsafe-inline'"];
  // Next.js dev mode evaluates code for fast refresh; production does not.
  if (!opts.production) scriptSrc.push("'unsafe-eval'");
  const connectSrc = ["'self'", ...opts.wsOrigins];
  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(opts: {
  production: boolean;
  https: boolean;
  env: Env;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Security-Policy": contentSecurityPolicy({
      production: opts.production,
      wsOrigins: websocketOrigins(opts.env),
    }),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  };
  // Only over TLS: an HSTS header on plain http is ignored by browsers and
  // would mislead anyone reading the response.
  if (opts.production && opts.https) {
    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  return headers;
}

/** Whether the original client request used TLS (directly or via a proxy). */
export function requestIsHttps(url: string, forwardedProto: string | null): boolean {
  const first = (forwardedProto ?? "").split(",")[0].trim().toLowerCase();
  if (first) return first === "https";
  return url.startsWith("https://");
}
