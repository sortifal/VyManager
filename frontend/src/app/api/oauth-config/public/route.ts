import { NextRequest, NextResponse } from "next/server";
import { getBackendUrl } from "@/lib/backend-proxy";
import { currentAuthEnv, mergePublicProviders, type PublicProvider } from "@/lib/auth-env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public endpoint used by the login page: enabled providers with no secrets,
// plus whether email + password sign-in exists. The backend owns the
// database providers; the env-managed provider (auth-env.ts) is added here.
export async function GET(request: NextRequest) {
  let dbProviders: PublicProvider[] = [];
  try {
    const res = await fetch(`${getBackendUrl()}/oauth-config/public${request.nextUrl.search}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { providers?: PublicProvider[] };
      dbProviders = Array.isArray(data.providers) ? data.providers : [];
    }
  } catch (err) {
    console.error("[OauthConfigPublic] Backend unreachable:", err);
  }
  return NextResponse.json(mergePublicProviders(currentAuthEnv(), dbProviders), {
    headers: { "Cache-Control": "no-store" },
  });
}
