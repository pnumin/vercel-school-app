import { RedisCoordinator } from "../src/server/coordinator";
import { readEnv } from "../src/server/env";
import { change, lectureRow } from "../src/server/models";
import { GoogleSheets } from "../src/server/sheets";

const env = readEnv();
const store = new GoogleSheets(env);
const coordinator = new RedisCoordinator(env);
await coordinator.exclusive(async () => {
  await store.initialize();
  const data = await store.read();
  if (data.Lectures.length === 0) {
    const now = Date.now();
    const iso = (offset: number) => new Date(now + offset).toISOString();
    await store.commit([
      change(
        "Lectures",
        lectureRow.parse({
          _row: 0,
          lecture_id: "SAMPLE-VERCEL-001",
          title: "바이브코딩으로 만드는 나의 첫 웹앱",
          description: "Vercel과 Google Sheets를 활용하는 특강입니다.",
          location: "컴퓨터 실습실",
          start_at: iso(7 * 86400000),
          end_at: iso(7 * 86400000 + 7200000),
          apply_start_at: iso(-86400000),
          apply_end_at: iso(6 * 86400000),
          capacity: 20,
          recruitment_status: "OPEN",
          created_at: iso(0),
          updated_at: iso(0),
        }),
      ),
    ]);
  }
});
console.log(
  "시트 준비 완료. Admins 탭에 교사 이메일 / 이름 / TRUE를 직접 등록하세요. 기존 행은 삭제하지 않았습니다.",
);
