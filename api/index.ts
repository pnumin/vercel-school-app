import type { IncomingMessage, ServerResponse } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { ZodError } from "zod";
import { BodyReadError, prepareRequestBody } from "../src/server/node-request.js";
import { productionApp } from "../src/server/runtime.js";

let listener: ReturnType<typeof getRequestListener> | undefined;
export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  try {
    listener ??= getRequestListener(productionApp().fetch);
    await prepareRequestBody(request);
    await listener(request, response);
  } catch (error) {
    if (error instanceof BodyReadError) {
      response.statusCode = error.status;
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Connection", "close");
      response.end(JSON.stringify({ ok: false, error: error.message, code: "REQUEST_BODY" }));
      return;
    }
    const fields =
      error instanceof ZodError
        ? [...new Set(error.issues.map((issue) => String(issue.path[0] ?? "configuration")))]
        : [];
    const code = error instanceof ZodError ? "SERVER_CONFIG" : "SERVER_STARTUP";
    console.error(
      JSON.stringify({
        event: "server_initialization_failed",
        code,
        fields,
        type: error instanceof Error ? error.name : "Unknown",
      }),
    );
    if (response.headersSent) {
      response.end();
      return;
    }
    response.statusCode = 500;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end(
      JSON.stringify({
        ok: false,
        code,
        error: fields.length
          ? "Vercel의 Production 환경변수를 확인한 뒤 재배포하세요: " + fields.join(", ")
          : "서버를 시작하지 못했습니다. Vercel Logs의 서버 오류를 확인하세요.",
      }),
    );
  }
}
