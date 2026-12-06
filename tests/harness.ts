import { randomUUID } from "node:crypto";
import { decodeTables } from "../src/server/codec";
import type {
  ApprovalMail,
  Cell,
  Change,
  Coordinator,
  Data,
  Mailer,
  Store,
  Table,
} from "../src/server/models";
import { AppError, change, columns, identity, lectureRow } from "../src/server/models";
import { SchoolService } from "../src/server/service";
export class MemoryStore implements Store {
  raw: Record<Table, Cell[][]> = {
    Users: [[...columns.Users]],
    Admins: [[...columns.Admins]],
    Lectures: [[...columns.Lectures]],
    Applications: [[...columns.Applications]],
    AuditLogs: [[...columns.AuditLogs]],
    EmailJobs: [[...columns.EmailJobs]],
  };
  failNextCommit = false;
  async read(): Promise<Data> {
    return decodeTables(this.raw);
  }
  async commit(changes: readonly Change[]): Promise<void> {
    if (this.failNextCommit) {
      this.failNextCommit = false;
      throw new AppError("CONFIG", "Injected atomic write failure");
    }
    const next = structuredClone(this.raw);
    for (const item of changes) {
      if (item.row === 0) next[item.table].push([...item.values]);
      else next[item.table][item.row - 1] = [...item.values];
    }
    this.raw = next;
  }
}
export class MemoryCoordinator implements Coordinator {
  private busy = false;
  private readonly values = new Map<string, { readonly value: string; readonly expires: number }>();
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.busy) throw new AppError("BUSY", "처리 중입니다.");
    this.busy = true;
    try {
      return await work();
    } finally {
      this.busy = false;
    }
  }
  async get(key: string): Promise<unknown> {
    const value = this.values.get(key);
    return value && value.expires > Date.now() ? value.value : null;
  }
  async set(key: string, value: string, seconds: number): Promise<void> {
    this.values.set(key, { value, expires: Date.now() + seconds * 1000 });
  }
  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
}
export class TestMailer implements Mailer {
  readonly sent: ApprovalMail[] = [];
  failure: Error | null = null;
  async send(message: ApprovalMail): Promise<void> {
    if (this.failure) throw this.failure;
    this.sent.push(message);
  }
}
export const teacher = identity.parse({ sub: "teacher", email: "teacher@gmail.com", name: "교사" });
export const student = identity.parse({ sub: "student", email: "student@gmail.com", name: "학생" });
export const second = identity.parse({
  sub: "second",
  email: "second@gmail.com",
  name: "다른 학생",
});
export async function harness(appUrl = "http://localhost:3000") {
  const store = new MemoryStore();
  const coordinator = new MemoryCoordinator();
  const mailer = new TestMailer();
  const now = Date.now();
  await store.commit([
    change("Admins", { _row: 0, email: teacher.email, display_name: "교사", is_active: true }),
    change(
      "Lectures",
      lectureRow.parse({
        _row: 0,
        lecture_id: "sample-lecture",
        title: "바이브코딩으로 만드는 나의 첫 웹앱",
        description: "구글 시트와 Vercel로 특강 신청 앱을 만들어 봅니다.",
        start_at: new Date(now + 86400000 * 7).toISOString(),
        end_at: new Date(now + 86400000 * 7 + 7200000).toISOString(),
        location: "컴퓨터 실습실",
        apply_start_at: new Date(now - 86400000).toISOString(),
        apply_end_at: new Date(now + 86400000 * 6).toISOString(),
        capacity: 20,
        recruitment_status: "OPEN",
        created_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(),
      }),
    ),
  ]);
  const settings = { appUrl, contact: "담당 교사", privacy: "실습용 가상 학생 정보만 입력하세요." };
  const service = new SchoolService({ store, coordinator, mailer, settings });
  return { store, coordinator, mailer, service, settings };
}
export function applicationInput(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    lecture_id: "sample-lecture",
    request_id: randomUUID(),
    grade: "1",
    class_no: "1",
    student_no: "1",
    student_name: "홍길동",
    consent: true,
    ...overrides,
  };
}
