import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { ZodError } from "zod";
import type { AppDeps } from "./auth-routes.js";
import { authRoutes, equalSecret } from "./auth-routes.js";
import { actionInput } from "./inputs.js";
import { AppError, assertNever } from "./models.js";
import { Sessions } from "./session.js";
export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  const sessions = new Sessions(deps.coordinator);
  app.use("*", secureHeaders());
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
      c.req.header("Origin") !== deps.security.url
    )
      throw new AppError("FORBIDDEN", "요청 출처를 확인하지 못했습니다.");
    await next();
  });
  app.use(
    "/api/*",
    bodyLimit({
      maxSize: 32768,
      onError: (c) => c.json({ ok: false, error: "요청이 너무 큽니다." }, 413),
    }),
  );
  authRoutes(app, deps);
  app.get("/api/state", async (c) =>
    c.json({
      ok: true,
      data: await deps.service.state(await sessions.user(getCookie(c, "school_session"))),
    }),
  );
  app.post("/api/action", async (c) => {
    const user = await sessions.user(getCookie(c, "school_session"));
    const request = actionInput.parse(await c.req.json<unknown>());
    let data: unknown;
    switch (request.action) {
      case "apply":
        data = await deps.service.apply(user, request.input);
        break;
      case "review":
        data = await deps.service.review(user, request.input);
        break;
      case "saveLecture":
        data = await deps.service.saveLecture(user, request.input);
        break;
      case "retryEmail":
        data = await deps.service.retryEmail(user, request.input);
        break;
      case "adminList":
        data = await deps.service.adminList(user);
        break;
      case "processEmails":
        data = await deps.service.mail.drain(user);
        break;
      default:
        return assertNever(request);
    }
    return c.json({ ok: true, data });
  });
  app.get("/api/cron/mail", async (c) => {
    if (!equalSecret(c.req.header("Authorization") ?? "", `Bearer ${deps.security.cronSecret}`))
      throw new AppError("FORBIDDEN", "허용되지 않은 작업입니다.");
    return c.json({ ok: true, data: await deps.service.mail.drain() });
  });
  app.onError((error, c) => {
    if (error instanceof AppError) {
      const status =
        error.code === "AUTH"
          ? 401
          : error.code === "FORBIDDEN"
            ? 403
            : error.code === "BUSY"
              ? 503
              : error.code === "CONFIG"
                ? 500
                : 409;
      return c.json({ ok: false, error: error.message, code: error.code }, status);
    }
    if (error instanceof ZodError || error instanceof SyntaxError)
      return c.json({ ok: false, error: "입력값 또는 서버 설정을 확인하세요." }, 400);
    console.error(JSON.stringify({ event: "request_failed", type: error.name }));
    return c.json(
      { ok: false, error: "요청 처리에 실패했습니다. 잠시 후 새로고침해 상태를 확인하세요." },
      500,
    );
  });
  return app;
}
