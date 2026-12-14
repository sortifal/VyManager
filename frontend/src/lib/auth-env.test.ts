import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isEnvManagedProvider, mergePublicProviders, readAuthEnv, secureCookiesFor, twoFactorGateApplies } from "./auth-env";

// A production deployment that passes the transport checks.
const BASE = {
  BETTER_AUTH_URL: "https://vymanager.home.example",
  BETTER_AUTH_SECRET: "x".repeat(48),
};

const POCKET_ID = {
  ...BASE,
  OIDC_PROVIDER_ID: "pocket-id",
  OIDC_DISPLAY_NAME: "Pocket ID",
  OIDC_DISCOVERY_URL: "https://id.home.example/.well-known/openid-configuration",
  OIDC_CLIENT_ID: "client",
  OIDC_CLIENT_SECRET: "secret",
  OIDC_ADMIN_GROUP: "vymanager-admins",
};

describe("readAuthEnv", () => {
  it("keeps upstream behaviour when nothing is set", () => {
    const cfg = readAuthEnv(BASE, { production: true });
    assert.equal(cfg.passwordLogin, true);
    assert.equal(cfg.provider, null);
    assert.deepEqual(cfg.errors, []);
  });

  it("accepts a complete OAuth-only Pocket ID setup", () => {
    const cfg = readAuthEnv({ ...POCKET_ID, AUTH_PASSWORD_LOGIN: "false" }, { production: true });
    assert.deepEqual(cfg.errors, []);
    assert.equal(cfg.passwordLogin, false);
    assert.equal(cfg.provider?.providerId, "pocket-id");
    assert.equal(cfg.provider?.scopes, "openid email profile groups");
    assert.equal(cfg.provider?.groupsClaim, "groups");
  });

  it("refuses OAuth-only with no provider: nobody could sign in", () => {
    const cfg = readAuthEnv({ ...BASE, AUTH_PASSWORD_LOGIN: "false" }, { production: true });
    assert.equal(cfg.errors.length, 1);
    assert.match(cfg.errors[0], /needs an OIDC provider/);
  });

  it("requires an admin group so not every IdP account gets in", () => {
    const cfg = readAuthEnv({ ...POCKET_ID, OIDC_ADMIN_GROUP: "" }, { production: true });
    assert.ok(cfg.errors.some((e) => e.includes("OIDC_ADMIN_GROUP")));
  });

  it("requires https discovery in production but allows http in development", () => {
    const http = { ...POCKET_ID, OIDC_DISCOVERY_URL: "http://id.lan/.well-known/openid-configuration" };
    assert.ok(readAuthEnv(http, { production: true }).errors.some((e) => e.includes("https")));
    assert.deepEqual(readAuthEnv(http, { production: false }).errors, []);
  });

  it("rejects a discovery URL that is not the OIDC well-known document", () => {
    const cfg = readAuthEnv({ ...POCKET_ID, OIDC_DISCOVERY_URL: "https://id.home.example/" }, { production: true });
    assert.ok(cfg.errors.some((e) => e.includes("well-known")));
  });

  it("rejects provider ids that would break the callback URL", () => {
    const cfg = readAuthEnv({ ...POCKET_ID, OIDC_PROVIDER_ID: "Pocket ID/../x" }, { production: true });
    assert.ok(cfg.errors.some((e) => e.includes("OIDC_PROVIDER_ID")));
  });

  it("treats a missing secret as a configuration error, not an empty secret", () => {
    const cfg = readAuthEnv({ ...POCKET_ID, OIDC_CLIENT_SECRET: "   " }, { production: true });
    assert.ok(cfg.errors.some((e) => e.includes("OIDC_CLIENT_SECRET")));
  });
});

describe("env-managed provider", () => {
  const cfg = readAuthEnv({ ...POCKET_ID, AUTH_PASSWORD_LOGIN: "false" }, { production: true });

  it("is recognised by id only", () => {
    assert.equal(isEnvManagedProvider(cfg, "pocket-id"), true);
    assert.equal(isEnvManagedProvider(cfg, "github"), false);
  });

  it("replaces a database provider with the same id on the login page and never exposes secrets", () => {
    const merged = mergePublicProviders(cfg, [
      { providerId: "pocket-id", displayName: "Old row", enabled: true },
      { providerId: "github", displayName: "GitHub", enabled: true },
    ]);
    assert.deepEqual(merged.providers.map((p) => p.displayName), ["Pocket ID", "GitHub"]);
    assert.equal(merged.passwordLogin, false);
    assert.ok(!JSON.stringify(merged).includes("secret"));
  });
});

describe("twoFactorGateApplies", () => {
  it("does not force VyManager TOTP when the IdP is the only way in", () => {
    assert.equal(twoFactorGateApplies({ passwordLogin: false }), false);
    assert.equal(twoFactorGateApplies({ passwordLogin: true }), true);
  });
});

describe("transport hardening (production)", () => {
  it("refuses a plain-http public URL unless the risk is accepted explicitly", () => {
    const http = { ...BASE, BETTER_AUTH_URL: "http://192.168.1.1:3000" };
    assert.ok(readAuthEnv(http, { production: true }).errors.some((e) => e.includes("must be https")));
    assert.deepEqual(readAuthEnv({ ...http, AUTH_ALLOW_INSECURE_HTTP: "true" }, { production: true }).errors, []);
  });

  it("refuses a short auth secret", () => {
    const cfg = readAuthEnv({ ...BASE, BETTER_AUTH_SECRET: "short" }, { production: true });
    assert.ok(cfg.errors.some((e) => e.includes("BETTER_AUTH_SECRET")));
  });

  it("does not apply the production checks in development", () => {
    assert.deepEqual(readAuthEnv({}, { production: false }).errors, []);
  });

  it("marks cookies Secure exactly when the public URL is https", () => {
    assert.equal(secureCookiesFor({ BETTER_AUTH_URL: "https://vymanager.home.example" }), true);
    assert.equal(secureCookiesFor({ BETTER_AUTH_URL: "http://192.168.1.1:3000" }), false);
  });
});
