import { z } from "zod";

export const envSchema = z.object({
  APP_URL: z
    .url()
    .refine(
      (v) => v.startsWith("https://") || /^http:\/\/(localhost|127[.]0[.]0[.]1):[0-9]+$/.test(v),
      "HTTPS 공개 주소 또는 로컬 주소를 입력하세요.",
    )
    .transform((v) => v.replace(/\/$/, ""))
    .refine(
      (value) => new URL(value).origin === value,
      "APP_URL에는 경로·쿼리 없이 사이트 주소만 입력하세요.",
    ),
  AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.email(),
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: z
    .string()
    .min(30)
    .transform((v) => v.replace(/\\n/g, "\n")),
  SPREADSHEET_ID: z.string().min(10),
  UPSTASH_REDIS_REST_URL: z.url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  SMTP_USER: z.email(),
  SMTP_APP_PASSWORD: z
    .string()
    .min(1)
    .transform((v) => v.replace(/ /g, "")),
  CONTACT_EMAIL: z.string().default("담당 교사"),
  PRIVACY_NOTICE: z
    .string()
    .default(
      "실습용 가상 학생 정보를 입력하세요. 이메일·이름·학번은 신청 처리 및 승인 메일 안내에 사용하며 실습 종료 후 운영자가 삭제합니다.",
    ),
  CRON_SECRET: z.string().min(32),
  REDIS_PREFIX: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .default("school-vercel"),
});
export type Env = z.infer<typeof envSchema>;
export function readEnv(): Env {
  return envSchema.parse(process.env);
}
