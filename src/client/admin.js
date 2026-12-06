import { $, api, model, notice } from "./core";
import { action, badge, el, empty, lectureById, mailLabel, when } from "./dom";

export function renderAdmin(applications) {
  const filters = el("div", "filters");
  const lectureLabel = el("label", "", "특강");
  const lectureSelect = el("select");
  const allLectures = el("option", "", "전체 특강");
  allLectures.value = "";
  lectureSelect.append(allLectures);
  model.data.lectures.forEach((l) => {
    const option = el("option", "", l.title);
    option.value = l.lecture_id;
    lectureSelect.append(option);
  });
  lectureSelect.value = model.filters.lecture;
  lectureLabel.append(lectureSelect);
  const stateLabel = el("label", "", "상태");
  const stateSelect = el("select");
  [
    ["", "전체 상태"],
    ["PENDING", "승인 대기"],
    ["APPROVED", "승인 완료"],
    ["REJECTED", "반려"],
  ].forEach(([value, text]) => {
    const option = el("option", "", text);
    option.value = value;
    stateSelect.append(option);
  });
  stateSelect.value = model.filters.status;
  stateLabel.append(stateSelect);
  filters.append(lectureLabel, stateLabel);
  const counts = el("p", "counts");
  const grid = el("div", "cards");
  function fill() {
    model.filters = { lecture: lectureSelect.value, status: stateSelect.value };
    const inLecture = applications.filter(
      (a) => !lectureSelect.value || a.lecture_id === lectureSelect.value,
    );
    counts.textContent =
      "전체 " +
      inLecture.length +
      " · 대기 " +
      inLecture.filter((a) => a.status === "PENDING").length +
      " · 승인 " +
      inLecture.filter((a) => a.status === "APPROVED").length +
      " · 반려 " +
      inLecture.filter((a) => a.status === "REJECTED").length;
    const visible = inLecture.filter((a) => !stateSelect.value || a.status === stateSelect.value);
    grid.replaceChildren();
    visible.forEach((a) => {
      grid.append(adminCard(a));
    });
    if (!visible.length) grid.append(empty("해당 조건의 신청이 없습니다."));
  }
  lectureSelect.onchange = fill;
  stateSelect.onchange = fill;
  fill();
  $("content").append(
    action(
      "대기 메일 처리",
      async () => {
        await api("processEmails");
        await model.reload();
        notice("대기 메일을 처리했습니다.");
      },
      "quiet",
    ),
    filters,
    counts,
    grid,
  );
}
function adminCard(a) {
  const l = lectureById(a.lecture_id);
  const card = el("article", "card");
  card.append(
    badge(a.status),
    el("h2", "", `${a.student_name} · ${a.grade}학년 ${a.class_no}반 ${a.student_no}번`),
    el("p", "", l ? l.title : a.lecture_id),
    el("p", "muted small", a.student_email),
    el("p", "muted small", `접수: ${when(a.submitted_at)}`),
    el("p", "small", `접수번호: ${a.application_id}`),
  );
  if (a.rejection_reason) card.append(el("p", "error", `반려 사유: ${a.rejection_reason}`));
  if (a.reviewed_at)
    card.append(el("p", "small", `처리: ${a.reviewed_by} · ${when(a.reviewed_at)}`));
  card.append(el("p", "muted small", `승인 메일: ${mailLabel[a.email_status] || a.email_status}`));
  const actions = el("div", "actions");
  if (a.status === "PENDING") {
    actions.append(
      action("승인", async () => {
        if (!confirm(`${a.student_name} 학생의 신청을 승인할까요?`)) return;
        await api("review", { application_id: a.application_id, decision: "APPROVED" });
        await model.reload();
        notice("승인했습니다. 안내 메일은 발송 대기열에서 처리됩니다.");
      }),
    );
    actions.append(
      action(
        "반려",
        async () => {
          const reason = prompt("학생에게 보여 줄 반려 사유를 입력하세요.");
          if (reason === null) return;
          if (!reason.trim()) throw new Error("반려 사유를 입력하세요.");
          await api("review", { application_id: a.application_id, decision: "REJECTED", reason });
          await model.reload();
          notice("반려했습니다. 학생은 앱에서 사유를 확인할 수 있습니다.");
        },
        "danger",
      ),
    );
  }
  if (["FAILED", "UNKNOWN"].includes(a.email_status)) {
    actions.append(
      action(
        "메일 재발송",
        async () => {
          const message =
            a.email_status === "UNKNOWN"
              ? "이미 메일이 발송되었을 수 있어 중복 수신할 수 있습니다. 다시 발송할까요?"
              : "승인 메일을 다시 발송할까요?";
          if (!confirm(message)) return;
          await api("retryEmail", {
            application_id: a.application_id,
            confirm_duplicate: a.email_status === "UNKNOWN",
          });
          await model.reload();
          notice("메일을 발송 대기열에 다시 넣었습니다.");
        },
        "quiet",
      ),
    );
  }
  card.append(actions);
  return card;
}
function koreanLocal(value) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function openLecture(lecture = null) {
  const form = $("lectureForm");
  form.reset();
  $("lectureError").textContent = "";
  form.elements.lecture_id.value = lecture ? lecture.lecture_id : "";
  if (lecture) {
    ["title", "description", "location", "capacity", "recruitment_status"].forEach((key) => {
      form.elements[key].value = lecture[key];
    });
    ["start_at", "end_at", "apply_start_at", "apply_end_at"].forEach((key) => {
      form.elements[key].value = koreanLocal(lecture[key]);
    });
  }
  $("lectureDialog").showModal();
}
export async function saveLectureForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector("[type=submit]");
  button.disabled = true;
  $("lectureError").textContent = "";
  try {
    const values = Object.fromEntries(new FormData(form));
    ["start_at", "end_at", "apply_start_at", "apply_end_at"].forEach((key) => {
      values[key] = new Date(`${values[key]}:00+09:00`).toISOString();
    });
    await api("saveLecture", values);
    $("lectureDialog").close();
    await model.reload();
    notice("특강 정보를 저장했습니다.");
  } catch (error) {
    $("lectureError").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
