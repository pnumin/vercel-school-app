import { createHash, randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { Env } from "./env.js";
import type { Coordinator } from "./models.js";
import { AppError, UncertainWriteError } from "./models.js";
export function sessionKey(token: string): string {
  return `session:${createHash("sha256").update(token).digest("hex")}`;
}
export class RedisCoordinator implements Coordinator {
  readonly redis: Redis;
  readonly lockKey: string;
  private readonly prefix: string;
  constructor(env: Env) {
    this.redis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
      automaticDeserialization: false,
      retry: false,
      signal: () => AbortSignal.timeout(8000),
    });
    this.prefix = `${env.REDIS_PREFIX}:${env.SPREADSHEET_ID}:`;
    this.lockKey = `${this.prefix}write-lock`;
  }
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    const value = JSON.stringify({ owner: randomUUID(), acquiredAt: new Date().toISOString() });
    // Intentionally no lease expiry: a frozen old writer must never overlap a replacement writer.
    const acquired = await this.redis.set(this.lockKey, value, { nx: true });
    if (acquired !== "OK")
      throw new AppError(
        "BUSY",
        "다른 요청을 처리 중입니다. 잠시 후 다시 시도하세요. 계속되면 운영자에게 잠금 점검을 요청하세요.",
      );
    let release = true;
    try {
      return await work();
    } catch (error) {
      if (error instanceof UncertainWriteError) release = false;
      throw error;
    } finally {
      if (release)
        await this.redis.eval(
          'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end',
          [this.lockKey],
          [value],
        );
    }
  }
  async get(key: string): Promise<unknown> {
    return this.redis.get(this.prefix + key);
  }
  async set(key: string, value: string, seconds: number): Promise<void> {
    await this.redis.set(this.prefix + key, value, { ex: seconds });
  }
  async remove(key: string): Promise<void> {
    await this.redis.del(this.prefix + key);
  }
}
