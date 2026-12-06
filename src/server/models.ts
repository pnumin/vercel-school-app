import { z } from "zod";
export const userId = z.string().min(1).max(100).brand("UserId");
export const identity = z
  .object({
    sub: userId,
    email: z.string().trim().toLowerCase().pipe(z.email()),
    name: z.string().max(100),
  })
  .readonly();
export type Identity = z.infer<typeof identity>;
const row = { _row: z.number().int().nonnegative() };
const stamp = z.string();
export const userRow = z
  .object({
    ...row,
    google_sub: userId,
    email: z.email(),
    display_name: z.string(),
    created_at: stamp,
    last_login_at: stamp,
  })
  .readonly();
export const adminRow = z
  .object({
    ...row,
    email: z.string().trim().toLowerCase().pipe(z.email()),
    display_name: z.string(),
    is_active: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === "TRUE"),
  })
  .readonly();
export const lectureRow = z
  .object({
    ...row,
    lecture_id: z.string().min(1),
    title: z.string(),
    description: z.string(),
    start_at: z.iso.datetime(),
    end_at: z.iso.datetime(),
    location: z.string(),
    apply_start_at: z.iso.datetime(),
    apply_end_at: z.iso.datetime(),
    capacity: z.coerce.number().int().min(1).max(1000),
    recruitment_status: z.enum(["OPEN", "CLOSED"]),
    created_at: stamp,
    updated_at: stamp,
  })
  .readonly();
export const applicationRow = z
  .object({
    ...row,
    application_id: z.string().min(1),
    lecture_id: z.string().min(1),
    google_sub: userId,
    student_email: z.email(),
    grade: z.coerce.number().int().min(1).max(3),
    class_no: z.coerce.number().int().min(1).max(30),
    student_no: z.coerce.number().int().min(1).max(60),
    student_name: z.string(),
    status: z.enum(["PENDING", "APPROVED", "REJECTED"]),
    submitted_at: stamp,
    reviewed_at: stamp,
    reviewed_by: z.string(),
    rejection_reason: z.string(),
    request_id: z.string(),
    reviewed_sub: z.string(),
  })
  .readonly();
export const auditRow = z
  .object({
    ...row,
    log_id: z.string(),
    application_id: z.string(),
    previous_status: z.string(),
    new_status: z.string(),
    actor_sub: z.string(),
    actor_email: z.string(),
    acted_at: stamp,
    reason: z.string(),
  })
  .readonly();
export const emailRow = z
  .object({
    ...row,
    job_id: z.string(),
    application_id: z.string(),
    recipient_email: z.email(),
    status: z.enum(["QUEUED", "SENDING", "SENT", "FAILED", "UNKNOWN"]),
    attempt_count: z.coerce.number().int().nonnegative(),
    last_attempt_at: stamp,
    sent_at: stamp,
    last_error: z.string(),
    updated_at: stamp,
  })
  .readonly();
export type Lecture = z.infer<typeof lectureRow>;
export type Application = z.infer<typeof applicationRow>;
export type EmailJob = z.infer<typeof emailRow>;
export type Data = {
  readonly Users: readonly z.infer<typeof userRow>[];
  readonly Admins: readonly z.infer<typeof adminRow>[];
  readonly Lectures: readonly Lecture[];
  readonly Applications: readonly Application[];
  readonly AuditLogs: readonly z.infer<typeof auditRow>[];
  readonly EmailJobs: readonly EmailJob[];
};
export const columns = {
  Users: ["google_sub", "email", "display_name", "created_at", "last_login_at"],
  Admins: ["email", "display_name", "is_active"],
  Lectures: [
    "lecture_id",
    "title",
    "description",
    "start_at",
    "end_at",
    "location",
    "apply_start_at",
    "apply_end_at",
    "capacity",
    "recruitment_status",
    "created_at",
    "updated_at",
  ],
  Applications: [
    "application_id",
    "lecture_id",
    "google_sub",
    "student_email",
    "grade",
    "class_no",
    "student_no",
    "student_name",
    "status",
    "submitted_at",
    "reviewed_at",
    "reviewed_by",
    "rejection_reason",
    "request_id",
    "reviewed_sub",
  ],
  AuditLogs: [
    "log_id",
    "application_id",
    "previous_status",
    "new_status",
    "actor_sub",
    "actor_email",
    "acted_at",
    "reason",
  ],
  EmailJobs: [
    "job_id",
    "application_id",
    "recipient_email",
    "status",
    "attempt_count",
    "last_attempt_at",
    "sent_at",
    "last_error",
    "updated_at",
  ],
} as const;
export type Table = keyof typeof columns;
export type Cell = string | number | boolean;
export type Change = {
  readonly table: Table;
  readonly row: number;
  readonly values: readonly Cell[];
};
export function change(table: Table, record: Readonly<Record<string, Cell>>): Change {
  return {
    table,
    row: Number(record["_row"] ?? 0),
    values: columns[table].map((key) => record[key] ?? ""),
  };
}
export interface Store {
  read(): Promise<Data>;
  commit(changes: readonly Change[]): Promise<void>;
}
export interface Coordinator {
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  get(key: string): Promise<unknown>;
  set(key: string, value: string, seconds: number): Promise<void>;
  remove(key: string): Promise<void>;
}
export type ApprovalMail = {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly messageId: string;
};
export interface Mailer {
  send(mail: ApprovalMail): Promise<void>;
}
export type Settings = {
  readonly appUrl: string;
  readonly contact: string;
  readonly privacy: string;
};
export class AppError extends Error {
  constructor(
    readonly code: "AUTH" | "FORBIDDEN" | "INPUT" | "CONFLICT" | "BUSY" | "CONFIG",
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
export function assertNever(value: never): never {
  throw new AppError("INPUT", `지원하지 않는 작업입니다: ${String(value)}`);
}

export class UncertainWriteError extends AppError {
  constructor() {
    super(
      "BUSY",
      "시트 쓰기 결과를 확정할 수 없습니다. 운영자가 실행 내역과 시트를 확인할 때까지 쓰기 잠금을 유지합니다.",
    );
    this.name = "UncertainWriteError";
  }
}
