import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envSchema } from "../src/server/env";
import { lectureInput } from "../src/server/inputs";

const config = {
  APP_URL: "https://school.example",
  AUTH_SECRET: "s".repeat(32),
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "secret",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "service@example.com",
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k".repeat(40),
  SPREADSHEET_ID: "new-spreadsheet",
  UPSTASH_REDIS_REST_URL: "https://redis.example",
  UPSTASH_REDIS_REST_TOKEN: "token",
  SMTP_USER: "sender@gmail.com",
  SMTP_APP_PASSWORD: "app-password",
  CRON_SECRET: "c".repeat(32),
};
describe("deployment boundaries", () => {
  it("rejects an APP_URL containing a path that would break cookies and Origin checks", () => {
    expect(
      envSchema.safeParse({ ...config, APP_URL: "https://school.example/some-path" }).success,
    ).toBe(false);
  });
  it("accepts a stable site origin and normalizes its trailing slash", () => {
    expect(envSchema.parse({ ...config, APP_URL: "https://school.example/" }).APP_URL).toBe(
      "https://school.example",
    );
  });
  it("treats equal start and end timestamps as equal despite differing ISO precision", () => {
    const result = lectureInput.safeParse({
      title: "특강",
      description: "설명",
      location: "실습실",
      capacity: 10,
      recruitment_status: "OPEN",
      apply_start_at: "2026-12-01T00:00:00.000Z",
      apply_end_at: "2026-12-02T00:00:00.000Z",
      start_at: "2026-12-03T00:00:00.000Z",
      end_at: "2026-12-03T00:00:00Z",
    });
    expect(result.success).toBe(false);
  });
  it("includes the mobile viewport and uses no Apps Script client bridge", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toContain('name="viewport"');
    expect(html).not.toContain("include_(");
    expect(html).not.toContain("google.script.run");
  });
});
