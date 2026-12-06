import { createServer, IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { getRequestListener } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { expect, it, vi } from "vitest";
import { prepareRequestBody } from "../src/server/node-request";

it.each(["parsed-json", "consumed-empty", "unread-json"])(
  "responds when the platform request is %s",
  async (mode) => {
    const app = new Hono();
    app.use("*", bodyLimit({ maxSize: 32768 }));
    app.post("/action", async (c) => c.json({ ok: true, input: await c.req.json() }));
    app.post("/logout", (c) => c.json({ ok: true }));
    const listener = getRequestListener(app.fetch);
    const server = createServer(async (request, response) => {
      try {
        if (mode !== "unread-json") {
          const chunks: Buffer[] = [];
          for await (const chunk of request) chunks.push(Buffer.from(chunk));
          if (mode === "parsed-json")
            Object.assign(request, { body: JSON.parse(Buffer.concat(chunks).toString()) });
          if (mode === "consumed-empty") {
            delete request.headers["content-length"];
            request.rawHeaders = request.rawHeaders.filter(
              (_value, index, all) =>
                String(all[index - (index % 2)]).toLowerCase() !== "content-length",
            );
          }
        }
        await prepareRequestBody(request);
        await listener(request, response);
      } catch (error) {
        response.statusCode = 500;
        response.end(error instanceof Error ? error.name : "Error");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("address");
      const response = await fetch(
        "http://127.0.0.1:" + address.port + (mode === "consumed-empty" ? "/logout" : "/action"),
        {
          method: "POST",
          ...(mode === "consumed-empty"
            ? {}
            : {
                body: JSON.stringify({ action: "apply" }),
                headers: { "Content-Type": "application/json" },
              }),
          signal: AbortSignal.timeout(800),
        },
      ).catch(() => null);
      expect(response?.status).toBe(200);
      if (response) expect(await response.json()).toMatchObject({ ok: true });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

it("rejects an oversized platform-cached body before application processing", async () => {
  const request = Object.assign(new IncomingMessage(new Socket()), { body: "x".repeat(32769) });
  request.method = "POST";
  try {
    await expect(prepareRequestBody(request)).rejects.toMatchObject({ status: 413 });
  } finally {
    request.destroy();
  }
});
it("bounds an unfinished request-body read instead of waiting for the function timeout", async () => {
  vi.useFakeTimers();
  const request = new IncomingMessage(new Socket());
  request.method = "POST";
  request.headers["content-length"] = "1";
  try {
    const check = expect(prepareRequestBody(request)).rejects.toMatchObject({ status: 408 });
    await vi.advanceTimersByTimeAsync(5001);
    await check;
  } finally {
    request.destroy();
    vi.useRealTimers();
  }
});
