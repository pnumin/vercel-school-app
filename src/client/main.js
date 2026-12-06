import ky from "ky";
import { $, ApiError, api, model, notice, run, signedOut } from "./core";
import { bindForms, render } from "./views";

async function load() {
  model.data = await api("bootstrap");
  if (!model.data.user.isAdmin && ["admin", "manage"].includes(model.tab)) model.tab = "lectures";
  $("loginPanel").hidden = true;
  $("app").hidden = false;
  $("account").hidden = false;
  $("accountEmail").textContent =
    model.data.user.email + (model.data.user.isAdmin ? " · 관리자" : " · 학생");
  document.querySelectorAll(".admin-only").forEach((node) => {
    node.hidden = !model.data.user.isAdmin;
  });
  $("contact").textContent = `문의: ${model.data.contact}`;
  await render();
}
model.reload = load;
$("login").onclick = () => {
  window.location.assign("/api/auth/login");
};
$("logout").onclick = () =>
  run($("logout"), async () => {
    await ky.post("/api/auth/logout", { json: {}, timeout: 10000, retry: 0 });
    signedOut();
    notice("로그아웃했습니다.");
  });
$("refresh").onclick = () =>
  run($("refresh"), async () => {
    await load();
    notice("최신 상태로 새로고침했습니다.");
  });
document.querySelectorAll("[data-tab]").forEach((button) => {
  button.onclick = () =>
    run(button, async () => {
      model.tab = button.dataset.tab;
      await load();
      notice("");
    });
});
document.querySelectorAll("[data-close]").forEach((button) => {
  button.onclick = () => $(button.dataset.close).close();
});
bindForms();
try {
  await load();
} catch (error) {
  if (!(error instanceof ApiError && error.status === 401)) {
    if (error instanceof Error) notice(error.message, true);
    else throw error;
  }
}
const authError = new URLSearchParams(location.search).get("authError");
if (authError) {
  const messages = new Map([
    [
      "user_registration",
      "구글 인증 후 사용자 정보를 시트에 기록하지 못했습니다. 서비스 계정 개인 키, 시트 공유 및 시트 초기 설정을 확인하세요.",
    ],
    [
      "oauth_replay",
      "로그인 요청을 저장하지 못했습니다. Redis 연결과 쓰기 잠금 상태를 확인한 뒤 다시 로그인하세요.",
    ],
    ["session_creation", "로그인 세션을 저장하지 못했습니다. Redis 연결을 확인하세요."],
    [
      "google_exchange",
      "구글 계정 인증을 완료하지 못했습니다. OAuth 클라이언트 ID·보안 비밀·리디렉션 URI를 확인하세요.",
    ],
    [
      "expired",
      "로그인 요청이 만료되었거나 브라우저 정보가 일치하지 않습니다. 같은 주소에서 다시 로그인하세요.",
    ],
    [
      "cancelled",
      "로그인이 취소되었거나 로그인 요청 쿠키가 없습니다. 같은 브라우저에서 다시 로그인하세요.",
    ],
  ]);
  notice(
    messages.get(authError) ??
      "로그인을 완료하지 못했습니다. 서버 실행 로그의 실패 단계를 확인하세요.",
    true,
  );
  history.replaceState(null, "", "/");
}
