import { createTransport } from "nodemailer";
import { z } from "zod";
import type { Env } from "./env.js";
import type { ApprovalMail, Mailer } from "./models.js";
export class MailFailure extends Error {
  constructor(readonly certainty: "rejected" | "unknown") {
    super("메일 발송 결과를 확인하세요.");
    this.name = "MailFailure";
  }
}
export class GmailMailer implements Mailer {
  private readonly transport;
  constructor(private readonly env: Env) {
    this.transport = createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: env.SMTP_USER, pass: env.SMTP_APP_PASSWORD },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      pool: false,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  async send(mail: ApprovalMail): Promise<void> {
    try {
      const result = await this.transport.sendMail({
        from: { name: "학교 특강 신청 안내", address: this.env.SMTP_USER },
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        messageId: mail.messageId,
      });
      if (result.rejected.length) throw new MailFailure("rejected");
    } catch (error) {
      if (error instanceof MailFailure) throw error;
      const parsed = z.object({ code: z.string() }).safeParse(error);
      if (parsed.success && ["EAUTH", "EENVELOPE", "EDNS"].includes(parsed.data.code))
        throw new MailFailure("rejected");
      throw new MailFailure("unknown");
    }
  }
}
