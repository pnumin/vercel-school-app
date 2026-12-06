import { randomBytes } from "node:crypto";
import { z } from "zod";
import { sessionKey } from "./coordinator.js";
import type { Coordinator, Identity } from "./models.js";
import { AppError, identity } from "./models.js";

const session = z.object({ user: identity, expires: z.number() });
export class Sessions {
  constructor(private readonly coordinator: Coordinator) {}
  async create(user: Identity): Promise<string> {
    const token = randomBytes(32).toString("hex");
    await this.coordinator.set(
      sessionKey(token),
      JSON.stringify({ user, expires: Date.now() + 3600000 }),
      3600,
    );
    return token;
  }
  async user(token: string | undefined): Promise<Identity> {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new AppError("AUTH", "로그인해 주세요.");
    const raw = await this.coordinator.get(sessionKey(token));
    if (typeof raw !== "string") throw new AppError("AUTH", "로그인이 만료되었습니다.");
    const record = session.parse(JSON.parse(raw));
    if (record.expires <= Date.now()) throw new AppError("AUTH", "로그인이 만료되었습니다.");
    return record.user;
  }
  async remove(token: string | undefined): Promise<void> {
    if (token && /^[a-f0-9]{64}$/.test(token)) await this.coordinator.remove(sessionKey(token));
  }
}
