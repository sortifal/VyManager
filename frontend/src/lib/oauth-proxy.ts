import { NextRequest, NextResponse } from "next/server";
import { invalidateAuth } from "@/lib/auth";
import { proxyToBackend } from "@/lib/backend-proxy";
import { currentAuthEnv } from "@/lib/auth-env";

/**
 * The provider id a write targets: the path segment after /oauth-config/, or
 * the providerId in the body of a create (POST /oauth-config).
 */
async function targetProviderId(request: NextRequest, backendPath: string): Promise<string | null> {
  const match = backendPath.match(/^\/oauth-config\/([^/]+)/);
  if (match) return decodeURIComponent(match[1]);
  try {
    const body = (await request.clone().json()) as { providerId?: unknown };
    return typeof body.providerId === "string" ? body.providerId : null;
  } catch {
    return null;
  }
}

/**
 * Forward an oauth-config request (providers or role mappings) to the backend,
 * which owns oauth_providers and oauth_role_mappings.
 *
 * The backend performs the auth check and the write; on a successful write we
 * drop better-auth's in-process cache so the next login re-reads the config.
 * That cache lives here in the frontend (better-auth runs in this process), so
 * the backend cannot invalidate it — hence this thin proxy instead of pointing
 * the client straight at the backend.
 */
export async function proxyOauthConfig(
  request: NextRequest,
  backendPath: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
): Promise<Response> {
  // The env-managed provider (auth-env.ts) is read-only here: creating,
  // editing, disabling or re-mapping it in the UI would silently fight the
  // environment, so refuse instead.
  if (method !== "GET") {
    const env = currentAuthEnv().provider;
    if (env && (await targetProviderId(request, backendPath)) === env.providerId) {
      return NextResponse.json(
        { detail: `Provider "${env.providerId}" is configured by environment variables (OIDC_*) and cannot be changed here.` },
        { status: 409 },
      );
    }
  }
  return proxyToBackend(request, {
    path: backendPath,
    method,
    body: "text",
    response: "passthrough",
    logLabel: "OauthConfigProxy",
    onSuccess: method === "GET" ? undefined : () => invalidateAuth(),
  });
}
