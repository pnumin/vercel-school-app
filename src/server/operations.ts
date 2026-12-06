import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { applyInput, lectureInput, reviewInput } from "./inputs.js";
import type { Change, Data, Identity } from "./models.js";
import { AppError, applicationRow, change, lectureRow } from "./models.js";
import { requireAdmin } from "./policy.js";
export function makeApplication(data: Data, user: Identity, input: z.infer<typeof applyInput>) {
  const replay = data.Applications.find(
    (a) => a.google_sub === user.sub && a.request_id === input.request_id,
  );
  if (replay) {
    if (replay.lecture_id !== input.lecture_id)
      throw new AppError("CONFLICT", "다른 특강에서 사용한 요청 ID입니다.");
    return { application: replay, changes: [] };
  }
  const lecture = data.Lectures.find((l) => l.lecture_id === input.lecture_id);
  if (
    lecture?.recruitment_status !== "OPEN" ||
    Date.now() < Date.parse(lecture.apply_start_at) ||
    Date.now() >= Date.parse(lecture.apply_end_at)
  )
    throw new AppError("INPUT", "현재 신청 가능한 기간이 아닙니다.");
  const duplicate = data.Applications.some(
    (a) =>
      a.lecture_id === input.lecture_id &&
      (a.google_sub === user.sub ||
        (a.grade === input.grade &&
          a.class_no === input.class_no &&
          a.student_no === input.student_no)),
  );
  if (duplicate) throw new AppError("CONFLICT", "같은 계정 또는 학번으로 이미 신청한 특강입니다.");
  const application = applicationRow.parse({
    _row: 0,
    application_id: randomUUID(),
    lecture_id: input.lecture_id,
    google_sub: user.sub,
    student_email: user.email,
    grade: input.grade,
    class_no: input.class_no,
    student_no: input.student_no,
    student_name: input.student_name,
    status: "PENDING",
    submitted_at: new Date().toISOString(),
    reviewed_at: "",
    reviewed_by: "",
    reviewed_sub: "",
    rejection_reason: "",
    request_id: input.request_id,
  });
  return { application, changes: [change("Applications", application)] };
}
export function makeReview(data: Data, user: Identity, input: z.infer<typeof reviewInput>) {
  requireAdmin(data, user);
  const original = data.Applications.find((a) => a.application_id === input.application_id);
  if (!original) throw new AppError("INPUT", "신청을 찾을 수 없습니다.");
  if (original.status !== "PENDING") {
    if (original.status !== input.decision)
      throw new AppError("CONFLICT", "이미 처리된 신청입니다.");
    return { application: original, changes: [] };
  }
  if (input.decision === "APPROVED") {
    const lecture = data.Lectures.find((l) => l.lecture_id === original.lecture_id);
    const approved = data.Applications.filter(
      (a) => a.lecture_id === original.lecture_id && a.status === "APPROVED",
    ).length;
    if (!lecture || approved >= lecture.capacity)
      throw new AppError("CONFLICT", "정원이 가득 찼습니다.");
  }
  const now = new Date().toISOString();
  const application = applicationRow.parse({
    ...original,
    status: input.decision,
    reviewed_at: now,
    reviewed_by: user.email,
    reviewed_sub: user.sub,
    rejection_reason: input.decision === "REJECTED" ? input.reason : "",
  });
  const changes: Change[] = [
    change("Applications", application),
    change("AuditLogs", {
      _row: 0,
      log_id: `review:${original.application_id}`,
      application_id: original.application_id,
      previous_status: "PENDING",
      new_status: input.decision,
      actor_sub: user.sub,
      actor_email: user.email,
      acted_at: now,
      reason: application.rejection_reason,
    }),
  ];
  if (input.decision === "APPROVED")
    changes.push(
      change("EmailJobs", {
        _row: 0,
        job_id: `approval:${original.application_id}`,
        application_id: original.application_id,
        recipient_email: original.student_email,
        status: "QUEUED",
        attempt_count: 0,
        last_attempt_at: "",
        sent_at: "",
        last_error: "",
        updated_at: now,
      }),
    );
  return { application, changes };
}
export function makeLecture(data: Data, user: Identity, input: z.infer<typeof lectureInput>) {
  requireAdmin(data, user);
  const original = data.Lectures.find((l) => l.lecture_id === input.lecture_id);
  if (input.lecture_id && !original) throw new AppError("INPUT", "특강을 찾을 수 없습니다.");
  const approved = data.Applications.filter(
    (a) => a.lecture_id === input.lecture_id && a.status === "APPROVED",
  ).length;
  if (input.capacity < approved)
    throw new AppError("CONFLICT", "승인 인원보다 정원을 작게 변경할 수 없습니다.");
  const now = new Date().toISOString();
  return lectureRow.parse({
    ...input,
    _row: original?._row ?? 0,
    lecture_id: original?.lecture_id ?? randomUUID(),
    created_at: original?.created_at ?? now,
    updated_at: now,
  });
}
