import { z } from "zod";
import { RedisCoordinator } from "../src/server/coordinator";
import { readEnv } from "../src/server/env";
import { AppError } from "../src/server/models";

const coordinator = new RedisCoordinator(readEnv());
const record = await coordinator.redis.get<string>(coordinator.lockKey);
if (process.argv[2] === "status") {
  console.log(record ?? "현재 잠금 없음");
} else if (process.argv[2] === "release") {
  if (process.argv[3] !== "--confirm-no-running-writers")
    throw new AppError(
      "INPUT",
      "Vercel의 모든 쓰기 요청이 종료된 것을 확인한 뒤 --confirm-no-running-writers를 추가하세요.",
    );
  if (record) {
    const parsed = z
      .object({ owner: z.string(), acquiredAt: z.iso.datetime() })
      .parse(JSON.parse(record));
    const acquired = Date.parse(String(parsed.acquiredAt));
    if (!Number.isFinite(acquired) || Date.now() - acquired < 180000)
      throw new AppError("BUSY", "최근 3분 이내 잠금은 해제하지 않습니다. 실행 종료를 확인하세요.");
    const removed = await coordinator.redis.eval(
      'if redis.call("GET",KEYS[1])==ARGV[1] then return redis.call("DEL",KEYS[1]) else return 0 end',
      [coordinator.lockKey],
      [record],
    );
    console.log("잠금 해제 결과:", removed);
  } else console.log("해제할 잠금이 없습니다.");
} else throw new AppError("INPUT", "status 또는 release 명령을 사용하세요.");
