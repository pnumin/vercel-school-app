import { model, run } from "./core";
export function el(tag, className = "", text = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}
export function action(text, handler, className = "") {
  const button = el("button", className, text);
  button.type = "button";
  button.onclick = () => run(button, handler);
  return button;
}
export const statusLabel = {
  PENDING: "승인 대기",
  APPROVED: "승인 완료 · 신청 확정",
  REJECTED: "반려",
};
export const mailLabel = {
  NOT_REQUIRED: "발송 대상 아님",
  QUEUED: "발송 대기",
  SENDING: "발송 중",
  SENT: "발송 요청 완료",
  FAILED: "발송 실패",
  UNKNOWN: "발송 여부 확인 필요",
};
export function badge(status) {
  return el(
    "span",
    `badge ${status === "APPROVED" ? "good" : status === "REJECTED" ? "bad" : ""}`,
    statusLabel[status] || status,
  );
}
export function when(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short",
    hour12: false,
  }).format(new Date(value));
}
export function empty(message) {
  return el("p", "empty", message);
}
export function lectureById(id) {
  return model.data.lectures.find((l) => l.lecture_id === id);
}
export function accepting(l) {
  return (
    l.recruitment_status === "OPEN" &&
    Date.now() >= Date.parse(l.apply_start_at) &&
    Date.now() < Date.parse(l.apply_end_at)
  );
}
