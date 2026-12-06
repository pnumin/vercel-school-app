import { expect, it } from "vitest";
import { ApiError, readApiResponse } from "../src/client/response";

it("explains an upstream Vercel text error without leaking its body or failing JSON parsing", async () => {
  const response = new Response("A server error has occurred PRIVATE_INTERNAL_VALUE", {
    status: 500,
    headers: { "Content-Type": "text/plain" },
  });
  const error = await readApiResponse(response).catch((error) => error);
  expect(error).toBeInstanceOf(ApiError);
  if (!(error instanceof ApiError)) throw new Error("Expected ApiError");
  expect(error.message).toContain("HTTP 500");
  expect(error.message).not.toContain("PRIVATE_INTERNAL_VALUE");
  expect(error.message).not.toContain("Unexpected token");
});
it("returns a sanitized server configuration message from a valid JSON response", async () => {
  const response = Response.json(
    { ok: false, error: "Production 환경변수 확인: APP_URL" },
    { status: 500 },
  );
  await expect(readApiResponse(response)).rejects.toThrow("APP_URL");
});
it("rejects malformed JSON from an upstream function", async () => {
  await expect(
    readApiResponse(
      new Response("broken", { status: 500, headers: { "Content-Type": "application/json" } }),
    ),
  ).rejects.toThrow("HTTP 500");
});
it("returns successful API data", async () => {
  await expect(
    readApiResponse(Response.json({ ok: true, data: { status: "PENDING" } })),
  ).resolves.toEqual({ status: "PENDING" });
});
