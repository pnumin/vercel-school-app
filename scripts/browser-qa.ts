import assert from "node:assert/strict";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { chromium } from "playwright";
import { testSite } from "../tests/site";

const folder = path.resolve("docs/qa");
await mkdir(folder, { recursive: true });
const site = await testSite("http://localhost:4173");
site.app.get("*", serveStatic({ root: "./dist" }));
const server = serve({ fetch: site.app.fetch, hostname: "127.0.0.1", port: 4173 });
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
let executable = process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"];
if (!executable && process.platform === "win32") {
  try {
    await access(edge);
    executable = edge;
  } catch (error) {
    if (!(error instanceof Error)) throw error;
  }
}
const browser = await chromium.launch({
  headless: true,
  ...(executable ? { executablePath: executable } : {}),
});
const pageErrors: string[] = [];
async function login(role: "student" | "teacher", width: number) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.goto("http://localhost:4173");
  await page.getByRole("button", { name: "Google 계정으로 로그인", exact: true }).click();
  await page
    .getByRole("link", { name: role === "student" ? "학생 계정" : "교사 계정", exact: true })
    .click();
  await page.locator("#app").waitFor({ state: "visible" });
  assert.equal(new URL(page.url()).pathname, "/");
  return page;
}
async function capture(page: import("playwright").Page, name: string) {
  await page.screenshot({ path: path.join(folder, `${name}.png`), fullPage: true });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    `${name} overflow`,
  );
}
try {
  for (const width of [375, 768, 1280]) {
    const p = await login("student", width);
    await capture(p, `student-${width}`);
    await p.context().close();
  }
  const student = await login("student", 375);
  await student.getByRole("button", { name: "신청하기", exact: true }).click();
  await student.getByLabel("학년", { exact: true }).fill("1");
  await student.getByLabel("반", { exact: true }).fill("1");
  await student.getByLabel("번호", { exact: true }).fill("1");
  await student.getByLabel("이름", { exact: true }).fill("홍길동");
  await student.getByRole("checkbox").check();
  await capture(student, "application-375");
  await student.getByRole("button", { name: "신청하고 승인 기다리기" }).click();
  await student.locator("#notice").filter({ hasText: "접수되었습니다" }).waitFor();
  for (const width of [375, 768, 1280]) {
    const teacher = await login("teacher", width);
    await teacher.getByRole("button", { name: "신청 관리", exact: true }).click();
    await teacher
      .locator("#content")
      .getByRole("heading", { name: /홍길동/ })
      .waitFor();
    await capture(teacher, `admin-${width}`);
    if (width === 1280) {
      teacher.once("dialog", (d) => d.accept());
      await teacher.getByRole("button", { name: "승인", exact: true }).click();
      await teacher.locator("#notice").filter({ hasText: "승인했습니다" }).waitFor();
      assert.equal(site.mailer.sent.length, 1);
      assert.equal(site.mailer.sent[0]?.to, "student@gmail.com");
      await teacher.getByRole("button", { name: "특강 관리", exact: true }).click();
      await teacher.getByRole("button", { name: "특강 수정", exact: true }).click();
      await teacher.getByLabel("정원", { exact: true }).fill("25");
      await teacher.getByRole("button", { name: "저장", exact: true }).click();
      await teacher.locator("#notice").filter({ hasText: "저장했습니다" }).waitFor();
      assert.equal((await site.store.read()).Lectures[0]?.capacity, 25);
    }
    await teacher.context().close();
  }
  await student.getByRole("button", { name: "새로고침", exact: true }).click();
  await student.locator("#content").getByText("승인 완료 · 신청 확정", { exact: true }).waitFor();
  await capture(student, "approved-375");
  assert.equal(await student.locator('[data-tab="admin"]').isVisible(), false);
  await student.getByRole("button", { name: "로그아웃", exact: true }).click();
  await student.locator("#loginPanel").waitFor({ state: "visible" });
  await capture(student, "login-375");
  await student.context().close();
  assert.deepEqual(pageErrors, []);
  const summary = {
    result: "PASS",
    widths: [375, 768, 1280],
    login:
      "same-tab OAuth callback with local fake identity provider; real signed cookies and sessions",
    flow: "login -> apply -> approve -> mail -> result -> edit -> logout",
    pageErrors,
    liveGoogle: false,
    liveSheets: false,
    liveGmail: false,
  };
  await writeFile(path.join(folder, "result.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
  server.close();
}
