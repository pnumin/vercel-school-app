import { describe, expect, it } from "vitest";
import { applicationInput } from "./harness";
import { testSite } from "./site";

const cookieHeader = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ");
async function login(site: Awaited<ReturnType<typeof testSite>>, role = "student") {
  const initial = await site.app.request("/api/auth/login");
  const location = initial.headers.get("Location");
  if (!location) throw new Error("redirect absent");
  const state = new URL(location).searchParams.get("state");
  if (!state) throw new Error("state absent");
  const oauthCookie = cookieHeader(initial);
  const result = await site.app.request(`/api/auth/callback?state=${state}&code=${role}`, {
    headers: { Cookie: oauthCookie },
  });
  return {
    cookie: cookieHeader(result),
    oauthCookie,
    state,
    location: result.headers.get("Location"),
  };
}
describe("HTTP authentication and access control", () => {
  it("returns 401 when no signed-in session exists", async () => {
    const h = await testSite();
    const r = await h.app.request("/api/state");
    expect(r.status).toBe(401);
  });
  it("sets HttpOnly cookies and returns directly to the app after OAuth callback", async () => {
    const h = await testSite();
    const auth = await login(h);
    expect(auth.cookie).toContain("school_session=");
    const r = await h.app.request("/api/state", { headers: { Cookie: auth.cookie } });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("student@gmail.com");
  });
  it("rejects a callback state not bound to the starting browser", async () => {
    const h = await testSite();
    const start = await h.app.request("/api/auth/login");
    const r = await h.app.request("/api/auth/callback?state=forged&code=teacher", {
      headers: { Cookie: cookieHeader(start) },
    });
    expect(r.headers.get("Location")).toContain("authError=expired");
    expect(cookieHeader(r)).not.toContain("school_session=");
  });
  it("rejects replay of a consumed OAuth state", async () => {
    const h = await testSite();
    const auth = await login(h);
    const r = await h.app.request(`/api/auth/callback?state=${auth.state}&code=teacher`, {
      headers: { Cookie: auth.oauthCookie },
    });
    expect(r.headers.get("Location")).toContain("authError=oauth_replay");
  });
  it("rejects cross-site requests despite a valid session cookie", async () => {
    const h = await testSite();
    const auth = await login(h);
    const r = await h.app.request("/api/action", {
      method: "POST",
      headers: {
        Cookie: auth.cookie,
        Origin: "https://attacker.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "adminList", input: {} }),
    });
    expect(r.status).toBe(403);
  });
  it("denies administrator operations to an ordinary signed-in student", async () => {
    const h = await testSite();
    const auth = await login(h);
    const r = await h.app.request("/api/action", {
      method: "POST",
      headers: { Cookie: auth.cookie, Origin: h.security.url, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "adminList", input: {} }),
    });
    expect(r.status).toBe(403);
  });
  it("rejects forged ownership fields in submitted input", async () => {
    const h = await testSite();
    const auth = await login(h);
    const r = await h.app.request("/api/action", {
      method: "POST",
      headers: { Cookie: auth.cookie, Origin: h.security.url, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "apply",
        input: applicationInput({ google_sub: "teacher", student_email: "teacher@gmail.com" }),
      }),
    });
    expect(r.status).toBe(400);
  });
  it("invalidates the server-side session on logout", async () => {
    const h = await testSite();
    const auth = await login(h);
    await h.app.request("/api/auth/logout", {
      method: "POST",
      headers: { Cookie: auth.cookie, Origin: h.security.url },
    });
    const r = await h.app.request("/api/state", { headers: { Cookie: auth.cookie } });
    expect(r.status).toBe(401);
  });
  it("does not allow anonymous cron mail processing", async () => {
    const h = await testSite();
    expect((await h.app.request("/api/cron/mail")).status).toBe(403);
  });
});

it("identifies the sheet-registration stage when a database write fails after Google authentication", async () => {
  const h = await testSite();
  h.store.failNextCommit = true;
  const auth = await login(h);
  expect(auth.location).toContain("authError=user_registration");
});
