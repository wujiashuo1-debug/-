// HTTP is an explicit temporary deployment mode; HTTPS remains the default.
export function secureSessionCookie() {
  if (process.env.AUTH_ALLOW_HTTP === "true" && process.env.APP_ORIGIN) {
    try {
      if (new URL(process.env.APP_ORIGIN).protocol === "http:") return false;
    } catch {
      // Invalid configuration must not weaken the default cookie policy.
    }
  }
  return process.env.NODE_ENV === "production";
}
