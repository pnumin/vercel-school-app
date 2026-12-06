import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { RedisCoordinator } from "../src/server/coordinator";
import { readEnv } from "../src/server/env";
import { UncertainWriteError } from "../src/server/models";

const memory = new Map<string, string>();
const commands: (string | number)[][] = [];
const commandSchema = z.array(z.union([z.string(), z.number()]));
function execute(command: (string | number)[]) {
  commands.push(command);
  const verb = String(command[0]).toUpperCase();
  const key = String(command[1]);
  let result: unknown = null;
  switch (verb) {
    case "SET":
      if ((!command.includes("nx") && !command.includes("NX")) || !memory.has(key)) {
        memory.set(key, String(command[2]));
        result = "OK";
      }
      break;
    case "GET":
      result = memory.get(key) ?? null;
      break;
    case "DEL":
      result = memory.delete(key) ? 1 : 0;
      break;
    case "EVAL": {
      const lockKey = String(command[3]);
      const owner = String(command[4]);
      result = memory.get(lockKey) === owner ? (memory.delete(lockKey) ? 1 : 0) : 0;
      break;
    }
    default:
      throw new Error(`Unexpected Redis command ${verb}`);
  }
  return { result };
}
const server = createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const raw: unknown = JSON.parse(Buffer.concat(chunks).toString());
    const result =
      req.url === "/pipeline"
        ? z.array(commandSchema).parse(raw).map(execute)
        : execute(commandSchema.parse(raw));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result));
  } catch (error) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : "invalid request" }));
  }
});
let url = "";
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("address");
  url = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
function env(prefix: string) {
  return readEnvForTest(prefix);
}
function readEnvForTest(prefix: string) {
  const source = {
    APP_URL: "http://localhost:3000",
    AUTH_SECRET: "s".repeat(32),
    GOOGLE_CLIENT_ID: "client",
    GOOGLE_CLIENT_SECRET: "secret",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "service@example.com",
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k".repeat(40),
    SPREADSHEET_ID: "test-spreadsheet",
    UPSTASH_REDIS_REST_URL: url,
    UPSTASH_REDIS_REST_TOKEN: "token",
    SMTP_USER: "sender@gmail.com",
    SMTP_APP_PASSWORD: "password",
    CRON_SECRET: "c".repeat(32),
    REDIS_PREFIX: prefix,
  };
  const saved = { ...process.env };
  Object.assign(process.env, source);
  const result = readEnv();
  process.env = saved;
  return result;
}
describe("Redis SDK over real HTTP boundary", () => {
  it("excludes another server instance while a writer owns the lock", async () => {
    const first = new RedisCoordinator(env("overlap"));
    const second = new RedisCoordinator(env("overlap"));
    let release = () => {};
    let entered = () => {};
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const work = first.exclusive(async () => {
      entered();
      await wait;
      return "done";
    });
    await started;
    await expect(second.exclusive(async () => "overlap")).rejects.toThrow("처리 중");
    release();
    await expect(work).resolves.toBe("done");
    await expect(second.exclusive(async () => "next")).resolves.toBe("next");
    const set = commands.find((c) => String(c[0]).toUpperCase() === "SET");
    expect(set?.map(String)).not.toContain("EX");
  });
  it("retains the lock after an uncertain Sheets write instead of allowing a second writer", async () => {
    const first = new RedisCoordinator(env("uncertain"));
    const second = new RedisCoordinator(env("uncertain"));
    await expect(
      first.exclusive(async () => {
        throw new UncertainWriteError();
      }),
    ).rejects.toBeInstanceOf(UncertainWriteError);
    await expect(second.exclusive(async () => "unsafe")).rejects.toThrow("처리 중");
  });
});
