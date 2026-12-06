import { MailFailure } from "./mailer.js";
import type { Coordinator, EmailJob, Identity, Mailer, Settings, Store } from "./models.js";
import { AppError, change, UncertainWriteError } from "./models.js";
import { requireAdmin } from "./policy.js";
export type ServiceDeps = {
  readonly store: Store;
  readonly coordinator: Coordinator;
  readonly settings: Settings;
  readonly mailer: Mailer;
};
export class MailQueue {
  constructor(private readonly deps: ServiceDeps) {}
  async retry(
    user: Identity,
    request: { readonly application_id: string; readonly confirm_duplicate: boolean },
  ) {
    return this.deps.coordinator.exclusive(async () => {
      const data = await this.deps.store.read();
      requireAdmin(data, user);
      const job = data.EmailJobs.find((j) => j.application_id === request.application_id);
      if (!job || !["FAILED", "UNKNOWN"].includes(job.status))
        throw new AppError("INPUT", "재발송 대상이 아닙니다.");
      if (job.status === "UNKNOWN" && !request.confirm_duplicate)
        throw new AppError("INPUT", "중복 수신 가능성을 확인하세요.");
      await this.deps.store.commit([
        change("EmailJobs", {
          ...job,
          status: "QUEUED",
          attempt_count: 0,
          last_error: "",
          updated_at: new Date().toISOString(),
        }),
      ]);
      return { queued: true };
    });
  }
  async drain(user?: Identity) {
    return this.deps.coordinator.exclusive(async () => {
      const data = await this.deps.store.read();
      if (user) requireAdmin(data, user);
      const now = new Date().toISOString();
      const stale = data.EmailJobs.filter(
        (j) => j.status === "SENDING" && Date.now() - Date.parse(j.updated_at) > 120000,
      );
      await this.deps.store.commit(
        stale.map((j) =>
          change("EmailJobs", {
            ...j,
            status: "UNKNOWN",
            updated_at: now,
            last_error: "발송 중 실행이 중단되었습니다. 수신 여부를 확인하세요.",
          }),
        ),
      );
      const due = data.EmailJobs.filter(
        (j) =>
          j.status === "QUEUED" ||
          (j.status === "FAILED" &&
            j.attempt_count < 3 &&
            Date.now() - Date.parse(j.updated_at) >= 300000),
      ).slice(0, 2);
      for (const job of due) await this.deliver(job, data);
      return { processed: due.length };
    });
  }
  private async deliver(job: EmailJob, data: Awaited<ReturnType<Store["read"]>>) {
    const a = data.Applications.find((a) => a.application_id === job.application_id);
    const lecture = data.Lectures.find((l) => l.lecture_id === a?.lecture_id);
    if (a?.status !== "APPROVED" || !lecture || job.recipient_email !== a.student_email)
      throw new AppError("CONFIG", "메일 작업과 승인 기록을 확인하세요.");
    const now = new Date().toISOString();
    const running = {
      ...job,
      status: "SENDING",
      attempt_count: job.attempt_count + 1,
      last_attempt_at: now,
      updated_at: now,
    };
    await this.deps.store.commit([change("EmailJobs", running)]);
    const when = (s: string) =>
      new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(s));
    try {
      await this.deps.mailer.send({
        to: a.student_email,
        subject: `[학교 특강] ${lecture.title} 신청이 승인되었습니다`,
        messageId:
          "<" +
          job.job_id.replace(/[^a-zA-Z0-9-]/g, "-") +
          "@" +
          new URL(this.deps.settings.appUrl).hostname +
          ">",
        text:
          a.student_name +
          " 학생, 안녕하세요.\n\n신청하신 특강이 승인되었습니다.\n특강: " +
          lecture.title +
          "\n일시: " +
          when(lecture.start_at) +
          " ~ " +
          when(lecture.end_at) +
          "\n장소: " +
          lecture.location +
          "\n신청 상태: 승인 완료\n\n신청한 구글 계정으로 로그인해 내 신청 내역을 확인하세요.\n" +
          this.deps.settings.appUrl +
          "\n문의: " +
          this.deps.settings.contact,
      });
      await this.deps.store.commit([
        change("EmailJobs", {
          ...running,
          status: "SENT",
          sent_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          last_error: "",
        }),
      ]);
    } catch (error) {
      if (error instanceof UncertainWriteError) throw error;
      const confirmedFailure = error instanceof MailFailure && error.certainty === "rejected";
      await this.deps.store.commit([
        change("EmailJobs", {
          ...running,
          status: confirmedFailure ? "FAILED" : "UNKNOWN",
          updated_at: new Date().toISOString(),
          last_error: confirmedFailure
            ? "메일 계정·앱 비밀번호·수신 주소를 확인하세요."
            : "발송 여부가 불명확합니다. 수신 확인 후 재발송하세요.",
        }),
      ]);
    }
  }
}
