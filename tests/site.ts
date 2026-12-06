import { html } from "hono/html";
import { createApp } from "../src/server/app";
import type { GoogleLogin } from "../src/server/google-login";
import type { Identity } from "../src/server/models";
import { AppError } from "../src/server/models";
import { harness, student, teacher } from "./harness";
export async function testSite(url = "http://localhost:4173") {
  const h = await harness(url);
  const google: GoogleLogin = {
    async authorize(state, nonce) {
      return { url: `${url}/__qa/choose?state=${encodeURIComponent(state)}`, verifier: nonce };
    },
    async exchange(input): Promise<Identity> {
      if (input.nonce !== input.verifier) throw new AppError("AUTH", "잘못된 테스트 요청");
      switch (input.code) {
        case "student":
          return student;
        case "teacher":
          return teacher;
        default:
          throw new AppError("AUTH", "테스트 계정 없음");
      }
    },
  };
  const security = {
    url,
    secret: "local-test-cookie-signing-secret-32-characters",
    cronSecret: "local-test-cron-secret-32-characters",
  };
  const app = createApp({ service: h.service, coordinator: h.coordinator, google, security });
  app.get("/__qa/choose", (c) => {
    const state = c.req.query("state") ?? "";
    if (!/^[a-f0-9]{64}$/.test(state)) return c.text("invalid state", 400);
    return c.html(
      html`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>로컬 테스트 계정</title></head><body><h1>로컬 테스트용 인증 제공자</h1><p>실제 Google 로그인 화면이 아닙니다.</p><a href="/api/auth/callback?state=${state}&code=student">학생 계정</a><br><a href="/api/auth/callback?state=${state}&code=teacher">교사 계정</a></body></html>`,
    );
  });
  return { ...h, app, security };
}
