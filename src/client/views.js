import { openLecture, renderAdmin, saveLectureForm } from "./admin";
import { $, api, model, notice, randomHex } from "./core";
import { accepting, action, badge, el, empty, lectureById, when } from "./dom";
export async function render() {
  const titles = {
    lectures: "모집 중인 특강",
    mine: "내 신청 내역",
    admin: "신청 관리",
    manage: "특강 관리",
  };
  $("pageTitle").textContent = titles[model.tab];
  document.querySelectorAll("[data-tab]").forEach((button) => {
    if (button.dataset.tab === model.tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  $("content").replaceChildren();
  if (model.tab === "admin") return renderAdmin(await api("adminList"));
  if (model.tab === "mine") return renderMine();
  renderLectures(model.tab === "manage");
}
function renderLectures(manage) {
  if (manage) $("content").append(action("새 특강 등록", () => openLecture(), "quiet"));
  if (!model.data.lectures.length) {
    $("content").append(empty("등록된 특강이 없습니다."));
    return;
  }
  const grid = el("div", "cards");
  model.data.lectures.forEach((l) => {
    const card = el("article", "card");
    const open = accepting(l);
    card.append(
      el("span", "badge", open ? "모집 중" : "신청 기간 외 · 마감"),
      el("h2", "", l.title),
      el("p", "", l.description),
      el("p", "muted small", `일시: ${when(l.start_at)} ~ ${when(l.end_at)}`),
      el("p", "muted small", `장소: ${l.location}`),
      el("p", "muted small", `신청: ${when(l.apply_start_at)} ~ ${when(l.apply_end_at)}`),
      el("p", "", `승인 ${l.approved_count}명 / 정원 ${l.capacity}명`),
    );
    if (Number(l.approved_count) >= Number(l.capacity))
      card.append(el("p", "error", "정원 도달 · 신청해도 승인이 보장되지 않습니다."));
    const actions = el("div", "actions");
    if (manage) actions.append(action("특강 수정", () => openLecture(l), "quiet"));
    else {
      const applied = model.data.applications.some((a) => a.lecture_id === l.lecture_id);
      const button = action(
        applied ? "이미 신청한 특강" : open ? "신청하기" : "현재 신청 불가",
        () => openApply(l),
      );
      button.disabled = applied || !open;
      actions.append(button);
    }
    card.append(actions);
    grid.append(card);
  });
  $("content").append(grid);
}
function renderMine() {
  const applications = model.data.applications;
  if (!applications.length) {
    $("content").append(empty("아직 신청한 특강이 없습니다. 특강 둘러보기에서 신청해 보세요."));
    return;
  }
  const grid = el("div", "cards");
  applications.forEach((a) => {
    const l = lectureById(a.lecture_id);
    const card = el("article", "card");
    card.append(
      badge(a.status),
      el("h2", "", l ? l.title : "특강 정보 없음"),
      el("p", "small", `접수번호: ${a.application_id}`),
      el("p", "muted small", `신청: ${when(a.submitted_at)}`),
    );
    if (l)
      card.append(el("p", "", `일시: ${when(l.start_at)}`), el("p", "", `장소: ${l.location}`));
    if (a.reviewed_at) card.append(el("p", "muted small", `처리: ${when(a.reviewed_at)}`));
    if (a.status === "REJECTED") card.append(el("p", "error", `반려 사유: ${a.rejection_reason}`));
    if (a.status === "APPROVED")
      card.append(
        el(
          "p",
          "",
          "신청이 확정되었습니다. 로그인 계정 이메일로 안내됩니다. 메일이 없어도 이 화면에서 확인할 수 있습니다.",
        ),
      );
    grid.append(card);
  });
  $("content").append(grid);
}
function openApply(lecture) {
  model.lectureId = lecture.lecture_id;
  model.requestId = randomHex();
  $("applyForm").reset();
  $("applyError").textContent = "";
  $("applyTitle").textContent = lecture.title;
  $("applyEmail").textContent = model.data.user.email;
  $("privacy").textContent = model.data.privacy;
  $("applyDialog").showModal();
}
export function bindForms() {
  $("applyForm").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    $("applyError").textContent = "";
    try {
      const values = Object.fromEntries(new FormData(form));
      values.consent = form.elements.consent.checked;
      values.lecture_id = model.lectureId;
      values.request_id = model.requestId;
      const result = await api("apply", values);
      $("applyDialog").close();
      model.tab = "mine";
      await model.reload();
      notice(`접수되었습니다. 현재 승인 대기 상태입니다. 접수번호: ${result.application_id}`);
    } catch (error) {
      $("applyError").textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  $("lectureForm").onsubmit = saveLectureForm;
}
