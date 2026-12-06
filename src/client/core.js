import ky from "ky";
export const $ = (id) => document.getElementById(id);
export const model = {
  data: null,
  tab: "lectures",
  lectureId: "",
  requestId: "",
  filters: { lecture: "", status: "" },
  reload: async () => {},
};
export function notice(message, error = false) {
  $("notice").hidden = !message;
  $("notice").className = error ? "error" : "";
  $("notice").textContent = message;
}
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export function signedOut() {
  model.data = null;
  model.tab = "lectures";
  $("content").replaceChildren();
  document.querySelectorAll("dialog[open]").forEach((d) => {
    d.close();
  });
  $("app").hidden = true;
  $("account").hidden = true;
  $("loginPanel").hidden = false;
}
export async function api(action, input = {}) {
  const options = { timeout: 60000, retry: 0, throwHttpErrors: false, credentials: "same-origin" };
  const response =
    action === "bootstrap"
      ? await ky.get("/api/state", options)
      : await ky.post("/api/action", { ...options, json: { action, input } });
  if (response.status === 401) signedOut();
  const result = await response.json();
  if (!result.ok)
    throw new ApiError(result.error || "요청을 처리하지 못했습니다.", response.status);
  return result.data;
}
export async function run(button, work) {
  if (button) button.disabled = true;
  try {
    await work();
  } catch (error) {
    if (error instanceof Error) notice(error.message, true);
    else throw error;
  } finally {
    if (button) button.disabled = false;
  }
}
export function randomHex() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
