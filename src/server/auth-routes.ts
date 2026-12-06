import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Hono } from "hono";
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from "hono/cookie";
import { z } from "zod";
import type { GoogleLogin } from "./google-login.js";
import type { Coordinator } from "./models.js";
import { AppError } from "./models.js";
import type { SchoolService } from "./service.js";
import { Sessions } from "./session.js";
export type Security = {
  readonly url: string;
  readonly secret: string;
  readonly cronSecret: string;
};
export type AppDeps = {
  readonly service: SchoolService;
  readonly coordinator: Coordinator;
  readonly google: GoogleLogin;
  readonly security: Security;
};
const pendingSchema = z.object({
  state: z.string().length(64),
  nonce: z.string(),
  verifier: z.string(),
  expires: z.number(),
});
export function equalSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function authRoutes(app: Hono, deps: AppDeps): void {
  const secure = deps.security.url.startsWith("https:");
  const sessions = new Sessions(deps.coordinator);
  app.get("/api/auth/login", async (c) => {
    const state = randomBytes(32).toString("hex");
    const nonce = randomBytes(32).toString("hex");
    const auth = await deps.google.authorize(state, nonce);
    await setSignedCookie(
      c,
      "school_oauth",
      JSON.stringify({ state, nonce, verifier: auth.verifier, expires: Date.now() + 600000 }),
      deps.security.secret,
      { httpOnly: true, secure, sameSite: "Lax", maxAge: 600, path: "/api/auth" },
    );
    return c.redirect(auth.url);
  });
  app.get("/api/auth/callback", async (c) => {
    const cookie = await getSignedCookie(c, deps.security.secret, "school_oauth");
    deleteCookie(c, "school_oauth", { path: "/api/auth", secure });
    let stage = "request_validation";
    try {
      if (!cookie || c.req.query("error"))
        return c.redirect(`${deps.security.url}/?authError=cancelled`);
      const parsed = pendingSchema.safeParse(JSON.parse(cookie));
      const code = c.req.query("code");
      const state = c.req.query("state");
      if (
        !parsed.success ||
        !code ||
        !state ||
        parsed.data.expires <= Date.now() ||
        !equalSecret(parsed.data.state, state)
      )
        return c.redirect(`${deps.security.url}/?authError=expired`);
      stage = "oauth_replay";
      const key = `oauth-used:${parsed.data.state}`;
      // Serialize replay checks across Vercel instances; the cookie alone is not a replay store.
      await deps.coordinator.exclusive(async () => {
        if (await deps.coordinator.get(key))
          throw new AppError("AUTH", "이미 사용한 로그인 요청입니다.");
        await deps.coordinator.set(key, "used", 600);
      });
      stage = "google_exchange";
      const user = await deps.google.exchange({
        code,
        verifier: parsed.data.verifier,
        nonce: parsed.data.nonce,
      });
      stage = "user_registration";
      await deps.service.register(user);
      stage = "session_creation";
      const token = await sessions.create(user);
      setCookie(c, "school_session", token, {
        httpOnly: true,
        secure,
        sameSite: "Lax",
        maxAge: 3600,
        path: "/",
      });
      return c.redirect(`${deps.security.url}/`);
    } catch (error) {
      if (error instanceof Error)
        console.error(
          JSON.stringify({
            event: "google_login_failed",
            stage,
            type: error.name,
            code: error instanceof AppError ? error.code : undefined,
          }),
        );
      return c.redirect(`${deps.security.url}/?authError=${stage}`);
    }
  });
  app.post("/api/auth/logout", async (c) => {
    await sessions.remove(getCookie(c, "school_session"));
    deleteCookie(c, "school_session", { path: "/", secure });
    return c.json({ ok: true });
  });
}
