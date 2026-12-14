/**
 * Sign-in configuration that comes from the environment rather than the
 * database. Pure functions only, so they can be tested without a database.
 *
 * Fork default ("home edition"): one OIDC provider (e.g. Pocket ID with a
 * YubiKey) configured by env, and password sign-in switched off.
 *
 *   AUTH_PASSWORD_LOGIN    "false" turns email + password sign-in off.
 *                          Anything else (or unset) keeps upstream behaviour.
 *   OIDC_PROVIDER_ID       Slug used in the callback URL, e.g. "pocket-id".
 *   OIDC_DISPLAY_NAME      Button label, e.g. "Pocket ID".
 *   OIDC_DISCOVERY_URL     https://id.example.com/.well-known/openid-configuration
 *   OIDC_CLIENT_ID         From the IdP's client page.
 *   OIDC_CLIENT_SECRET     From the IdP's client page.
 *   OIDC_SCOPES            Default "openid email profile groups".
 *   OIDC_GROUPS_CLAIM      Default "groups".
 *   OIDC_ADMIN_GROUP       Required. Only members of this IdP group may sign
 *                          in, and they become VyManager admins. Everyone
 *                          else is refused before an account is created.
 *
 * Hardening, production only:
 *   BETTER_AUTH_URL must be https, because session cookies are bearer
 *   credentials for the router. AUTH_ALLOW_INSECURE_HTTP=true opts out for a
 *   lab setup on a trusted network.
 *   BETTER_AUTH_SECRET must be at least 32 characters.
 */

export interface EnvOidcProvider {
  providerId: string;
  displayName: string;
  discoveryUrl: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
  groupsClaim: string;
  adminGroup: string;
}

export interface AuthEnvConfig {
  passwordLogin: boolean;
  provider: EnvOidcProvider | null;
  /** Problems that make the configuration unsafe or unusable. */
  errors: string[];
}

type Env = Record<string, string | undefined>;

const PROVIDER_ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

export function readAuthEnv(env: Env, opts: { production: boolean }): AuthEnvConfig {
  const errors: string[] = [];
  const passwordLogin = clean(env.AUTH_PASSWORD_LOGIN).toLowerCase() !== "false";

  const discoveryUrl = clean(env.OIDC_DISCOVERY_URL);
  const anyOidc = [
    env.OIDC_PROVIDER_ID,
    env.OIDC_DISCOVERY_URL,
    env.OIDC_CLIENT_ID,
    env.OIDC_CLIENT_SECRET,
    env.OIDC_ADMIN_GROUP,
  ].some((v) => clean(v) !== "");

  let provider: EnvOidcProvider | null = null;
  if (anyOidc) {
    const providerId = clean(env.OIDC_PROVIDER_ID) || "pocket-id";
    const clientId = clean(env.OIDC_CLIENT_ID);
    const clientSecret = clean(env.OIDC_CLIENT_SECRET);
    const adminGroup = clean(env.OIDC_ADMIN_GROUP);

    if (!PROVIDER_ID_RE.test(providerId)) {
      errors.push("OIDC_PROVIDER_ID must be lowercase letters, digits and dashes.");
    }
    if (!discoveryUrl) errors.push("OIDC_DISCOVERY_URL is required.");
    if (!clientId) errors.push("OIDC_CLIENT_ID is required.");
    if (!clientSecret) errors.push("OIDC_CLIENT_SECRET is required.");
    // Without a group, anyone with an account at the IdP could sign in.
    if (!adminGroup) errors.push("OIDC_ADMIN_GROUP is required.");

    if (discoveryUrl) {
      let url: URL | null = null;
      try {
        url = new URL(discoveryUrl);
      } catch {
        errors.push("OIDC_DISCOVERY_URL is not a valid URL.");
      }
      if (url && opts.production && url.protocol !== "https:") {
        errors.push("OIDC_DISCOVERY_URL must use https in production.");
      }
      if (url && !url.pathname.endsWith("/.well-known/openid-configuration")) {
        errors.push("OIDC_DISCOVERY_URL must end in /.well-known/openid-configuration.");
      }
    }

    provider = {
      providerId,
      displayName: clean(env.OIDC_DISPLAY_NAME) || "Pocket ID",
      discoveryUrl,
      clientId,
      clientSecret,
      scopes: clean(env.OIDC_SCOPES) || "openid email profile groups",
      groupsClaim: clean(env.OIDC_GROUPS_CLAIM) || "groups",
      adminGroup,
    };
  }

  if (opts.production) {
    const baseUrl = clean(env.BETTER_AUTH_URL) || clean(env.NEXT_PUBLIC_APP_URL);
    const allowHttp = clean(env.AUTH_ALLOW_INSECURE_HTTP).toLowerCase() === "true";
    if (!baseUrl) {
      errors.push("BETTER_AUTH_URL is required in production.");
    } else if (!baseUrl.startsWith("https://") && !allowHttp) {
      errors.push(
        "BETTER_AUTH_URL must be https in production (session cookies would travel in clear text). " +
          "Put VyManager behind TLS, or set AUTH_ALLOW_INSECURE_HTTP=true to accept the risk.",
      );
    }
    if (clean(env.BETTER_AUTH_SECRET).length < 32) {
      errors.push("BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 48).");
    }
  }

  if (!passwordLogin && !provider) {
    errors.push(
      "AUTH_PASSWORD_LOGIN=false needs an OIDC provider (OIDC_* variables); otherwise nobody can sign in.",
    );
  }

  return { passwordLogin, provider, errors };
}

/** True when this provider id is owned by the environment and must not be edited in the UI. */
export function isEnvManagedProvider(cfg: AuthEnvConfig, providerId: string): boolean {
  return cfg.provider !== null && cfg.provider.providerId === providerId;
}

/**
 * With password sign-in off, every session comes from the IdP, which already
 * enforces the strong factor (a passkey such as a YubiKey). VyManager's own
 * TOTP enrollment needs a password, so its "require 2FA" gate must not apply.
 */
export function twoFactorGateApplies(cfg: Pick<AuthEnvConfig, "passwordLogin">): boolean {
  return cfg.passwordLogin;
}

let cached: AuthEnvConfig | null = null;

/** The running process's configuration (environment is fixed at startup). */
export function currentAuthEnv(): AuthEnvConfig {
  if (!cached) {
    cached = readAuthEnv(process.env, { production: process.env.NODE_ENV === "production" });
  }
  return cached;
}

export interface PublicProvider {
  providerId: string;
  displayName: string;
  enabled: boolean;
}

/**
 * What the login page may see: the database providers plus the env provider
 * (which replaces a database row with the same id), and whether the password
 * form exists. Never includes secrets.
 */
export function mergePublicProviders(
  cfg: AuthEnvConfig,
  dbProviders: PublicProvider[],
): { providers: PublicProvider[]; passwordLogin: boolean } {
  const env = cfg.provider;
  const providers = dbProviders.filter((p) => !env || p.providerId !== env.providerId);
  if (env) providers.unshift({ providerId: env.providerId, displayName: env.displayName, enabled: true });
  return { providers, passwordLogin: cfg.passwordLogin };
}

/** Secure cookies exactly when the public URL is https; browsers drop them otherwise. */
export function secureCookiesFor(env: Env): boolean {
  const baseUrl = clean(env.BETTER_AUTH_URL) || clean(env.NEXT_PUBLIC_APP_URL);
  return baseUrl.startsWith("https://");
}
