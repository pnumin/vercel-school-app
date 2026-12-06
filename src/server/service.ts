import type { z } from "zod";
import type { applyInput, lectureInput, retryInput, reviewInput } from "./inputs.js";
import type { ServiceDeps } from "./mail-queue.js";
import { MailQueue } from "./mail-queue.js";
import type { Identity } from "./models.js";
import { AppError, change } from "./models.js";
import { makeApplication, makeLecture, makeReview } from "./operations.js";
import { isAdmin, requireAdmin } from "./policy.js";
export class SchoolService {
  readonly mail: MailQueue;
  constructor(private readonly deps: ServiceDeps) {
    this.mail = new MailQueue(deps);
  }
  async register(user: Identity) {
    await this.deps.coordinator.exclusive(async () => {
      const data = await this.deps.store.read();
      const existing = data.Users.find((u) => u.google_sub === user.sub);
      const now = new Date().toISOString();
      await this.deps.store.commit([
        change("Users", {
          _row: existing?._row ?? 0,
          google_sub: user.sub,
          email: user.email,
          display_name: user.name,
          created_at: existing?.created_at ?? now,
          last_login_at: now,
        }),
      ]);
    });
  }
  async state(user: Identity) {
    const data = await this.deps.store.read();
    return {
      user: { email: user.email, name: user.name, isAdmin: isAdmin(data, user) },
      lectures: data.Lectures.map((l) => ({
        ...l,
        approved_count: data.Applications.filter(
          (a) => a.lecture_id === l.lecture_id && a.status === "APPROVED",
        ).length,
      })),
      applications: data.Applications.filter((a) => a.google_sub === user.sub),
      privacy: this.deps.settings.privacy,
      contact: this.deps.settings.contact,
    };
  }
  async apply(user: Identity, input: z.infer<typeof applyInput>) {
    return this.deps.coordinator.exclusive(async () => {
      const result = makeApplication(await this.deps.store.read(), user, input);
      await this.deps.store.commit(result.changes);
      return result.application;
    });
  }
  async review(user: Identity, input: z.infer<typeof reviewInput>) {
    const result = await this.deps.coordinator.exclusive(async () => {
      const result = makeReview(await this.deps.store.read(), user, input);
      await this.deps.store.commit(result.changes);
      return result.application;
    });
    if (result.status === "APPROVED") {
      try {
        await this.mail.drain();
      } catch (error) {
        if (!(error instanceof AppError && error.code === "BUSY")) throw error;
      }
    }
    return { status: result.status };
  }
  async adminList(user: Identity) {
    const data = await this.deps.store.read();
    requireAdmin(data, user);
    return data.Applications.map((a) => ({
      ...a,
      email_status:
        data.EmailJobs.find((j) => j.application_id === a.application_id)?.status ?? "NOT_REQUIRED",
    })).toSorted((a, b) => a.submitted_at.localeCompare(b.submitted_at));
  }
  async saveLecture(user: Identity, input: z.infer<typeof lectureInput>) {
    return this.deps.coordinator.exclusive(async () => {
      const lecture = makeLecture(await this.deps.store.read(), user, input);
      await this.deps.store.commit([change("Lectures", lecture)]);
      return { lecture_id: lecture.lecture_id };
    });
  }
  async retryEmail(user: Identity, input: z.infer<typeof retryInput>) {
    await this.mail.retry(user, input);
    return this.mail.drain(user);
  }
}
