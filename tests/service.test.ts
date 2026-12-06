import { describe, expect, it } from "vitest";
import { applyInput, lectureInput, retryInput, reviewInput } from "../src/server/inputs";
import { MailFailure } from "../src/server/mailer";
import { change } from "../src/server/models";
import { applicationInput, harness, second, student, teacher } from "./harness";

describe("school workflows", () => {
  it("stores a pending application for the authenticated account", async () => {
    const h = await harness();
    const input = applyInput.parse(applicationInput());
    const result = await h.service.apply(student, input);
    expect(result).toMatchObject({
      google_sub: student.sub,
      student_email: student.email,
      status: "PENDING",
    });
  });
  it("returns the existing receipt on request retry", async () => {
    const h = await harness();
    const input = applyInput.parse(applicationInput());
    const first = await h.service.apply(student, input);
    const retry = await h.service.apply(student, input);
    expect(retry.application_id).toBe(first.application_id);
    expect((await h.store.read()).Applications).toHaveLength(1);
  });
  it("blocks duplicate school numbers from a different Google account", async () => {
    const h = await harness();
    await h.service.apply(student, applyInput.parse(applicationInput()));
    await expect(h.service.apply(second, applyInput.parse(applicationInput()))).rejects.toThrow(
      "이미 신청",
    );
  });
  it("only returns the signed-in students applications", async () => {
    const h = await harness();
    await h.service.apply(student, applyInput.parse(applicationInput()));
    const state = await h.service.state(second);
    expect(state.applications).toHaveLength(0);
  });
  it("denies a user registered in Users but absent from Admins", async () => {
    const h = await harness();
    await h.service.register(student);
    await expect(h.service.adminList(student)).rejects.toThrow("권한");
  });
  it("revokes access immediately when the Admins row is disabled", async () => {
    const h = await harness();
    const admin = (await h.store.read()).Admins[0];
    if (!admin) throw new Error("fixture");
    await h.store.commit([change("Admins", { ...admin, is_active: false })]);
    await expect(h.service.adminList(teacher)).rejects.toThrow("권한");
  });
  it("approves atomically and sends exactly one message on repeated approval", async () => {
    const h = await harness();
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    const input = reviewInput.parse({ application_id: a.application_id, decision: "APPROVED" });
    await h.service.review(teacher, input);
    await h.service.review(teacher, input);
    expect(h.mailer.sent).toHaveLength(1);
    expect((await h.store.read()).AuditLogs).toHaveLength(1);
    expect((await h.store.read()).EmailJobs[0]?.status).toBe("SENT");
  });
  it("blocks a second approval after the last place is taken", async () => {
    const h = await harness();
    const l = (await h.store.read()).Lectures[0];
    if (!l) throw new Error("fixture");
    await h.store.commit([change("Lectures", { ...l, capacity: 1 })]);
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    const b = await h.service.apply(second, applyInput.parse(applicationInput({ student_no: 2 })));
    await h.service.review(
      teacher,
      reviewInput.parse({ application_id: a.application_id, decision: "APPROVED" }),
    );
    await expect(
      h.service.review(
        teacher,
        reviewInput.parse({ application_id: b.application_id, decision: "APPROVED" }),
      ),
    ).rejects.toThrow("정원");
  });
  it("rejects overlapping writes across two service requests", async () => {
    const h = await harness();
    const results = await Promise.allSettled([
      h.service.apply(student, applyInput.parse(applicationInput())),
      h.service.apply(student, applyInput.parse(applicationInput())),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await h.store.read()).Applications).toHaveLength(1);
  });
  it("keeps approval when Gmail rejects authentication and allows administrator retry", async () => {
    const h = await harness();
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    h.mailer.failure = new MailFailure("rejected");
    await h.service.review(
      teacher,
      reviewInput.parse({ application_id: a.application_id, decision: "APPROVED" }),
    );
    expect((await h.store.read()).Applications[0]?.status).toBe("APPROVED");
    expect((await h.store.read()).EmailJobs[0]?.status).toBe("FAILED");
    h.mailer.failure = null;
    await h.service.retryEmail(teacher, retryInput.parse({ application_id: a.application_id }));
    expect(h.mailer.sent).toHaveLength(1);
  });
  it("does not automatically resend an ambiguous SMTP result", async () => {
    const h = await harness();
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    h.mailer.failure = new MailFailure("unknown");
    await h.service.review(
      teacher,
      reviewInput.parse({ application_id: a.application_id, decision: "APPROVED" }),
    );
    await expect(
      h.service.retryEmail(teacher, retryInput.parse({ application_id: a.application_id })),
    ).rejects.toThrow("중복");
    expect((await h.store.read()).EmailJobs[0]?.status).toBe("UNKNOWN");
  });
  it("does not partially approve when the atomic batch write fails", async () => {
    const h = await harness();
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    h.store.failNextCommit = true;
    await expect(
      h.service.review(
        teacher,
        reviewInput.parse({ application_id: a.application_id, decision: "APPROVED" }),
      ),
    ).rejects.toThrow("atomic");
    const data = await h.store.read();
    expect(data.Applications[0]?.status).toBe("PENDING");
    expect(data.EmailJobs).toHaveLength(0);
    expect(data.AuditLogs).toHaveLength(0);
  });
  it("rejects missing consent and invalid dates at the API boundary", () => {
    expect(applyInput.safeParse(applicationInput({ consent: false })).success).toBe(false);
    expect(lectureInput.safeParse({}).success).toBe(false);
  });
  it("requires a rejection reason and sends no rejection mail", async () => {
    const h = await harness();
    const a = await h.service.apply(student, applyInput.parse(applicationInput()));
    expect(
      reviewInput.safeParse({ application_id: a.application_id, decision: "REJECTED" }).success,
    ).toBe(false);
    await h.service.review(
      teacher,
      reviewInput.parse({
        application_id: a.application_id,
        decision: "REJECTED",
        reason: "대상 학년 확인",
      }),
    );
    expect(h.mailer.sent).toHaveLength(0);
  });
});
