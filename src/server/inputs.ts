import { z } from "zod";

const name = z.string().trim().min(1).max(40);
export const applyInput = z
  .object({
    lecture_id: z.string().min(1).max(100),
    request_id: z.string().min(16).max(100),
    grade: z.coerce.number().int().min(1).max(3),
    class_no: z.coerce.number().int().min(1).max(30),
    student_no: z.coerce.number().int().min(1).max(60),
    student_name: name,
    consent: z.literal(true),
  })
  .strict()
  .readonly();
export const reviewInput = z
  .object({
    application_id: z.string().min(1).max(100),
    decision: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().trim().max(500).default(""),
  })
  .refine((v) => v.decision !== "REJECTED" || v.reason.length > 0, "반려 사유를 입력하세요.")
  .readonly();
export const retryInput = z
  .object({
    application_id: z.string().min(1).max(100),
    confirm_duplicate: z.boolean().default(false),
  })
  .readonly();
export const lectureInput = z
  .object({
    lecture_id: z.string().max(100).default(""),
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(2000),
    location: z.string().trim().min(1).max(100),
    start_at: z.iso.datetime(),
    end_at: z.iso.datetime(),
    apply_start_at: z.iso.datetime(),
    apply_end_at: z.iso.datetime(),
    capacity: z.coerce.number().int().min(1).max(1000),
    recruitment_status: z.enum(["OPEN", "CLOSED"]),
  })
  .refine(
    (v) =>
      Date.parse(v.apply_start_at) < Date.parse(v.apply_end_at) &&
      Date.parse(v.apply_end_at) <= Date.parse(v.start_at) &&
      Date.parse(v.start_at) < Date.parse(v.end_at),
    "신청 시작 < 신청 종료 ≤ 특강 시작 < 특강 종료 순서로 입력하세요.",
  )
  .readonly();
export const actionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("apply"), input: applyInput }),
  z.object({ action: z.literal("review"), input: reviewInput }),
  z.object({ action: z.literal("saveLecture"), input: lectureInput }),
  z.object({ action: z.literal("retryEmail"), input: retryInput }),
  z.object({ action: z.literal("adminList"), input: z.object({}) }),
  z.object({ action: z.literal("processEmails"), input: z.object({}) }),
]);
