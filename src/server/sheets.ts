import { JWT } from "google-auth-library";
import ky, { HTTPError } from "ky";
import { z } from "zod";
import { decodeTables } from "./codec.js";
import type { Env } from "./env.js";
import type { Cell, Change, Data, Store } from "./models.js";
import { AppError, columns, UncertainWriteError } from "./models.js";

const properties = z.object({
  sheets: z.array(z.object({ properties: z.object({ sheetId: z.number(), title: z.string() }) })),
});
const valueRange = z.object({
  values: z.array(z.array(z.union([z.string(), z.number(), z.boolean()]))).default([]),
});
const ranges = z.object({ valueRanges: z.array(valueRange) });
const cellValue = (value: Cell) => {
  switch (typeof value) {
    case "number":
      return { numberValue: value };
    case "boolean":
      return { boolValue: value };
    default:
      return { stringValue: value };
  }
};
export class GoogleSheets implements Store {
  private readonly auth: JWT;
  private readonly url: string;
  constructor(env: Env) {
    this.auth = new JWT({
      email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key: env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.SPREADSHEET_ID)}`;
  }
  async request(suffix: string, body?: unknown): Promise<unknown> {
    const { token } = await this.auth.getAccessToken();
    if (!token) throw new AppError("CONFIG", "서비스 계정 인증을 확인하세요.");
    return ky(this.url + suffix, {
      ...(body === undefined ? { method: "get" } : { method: "post", json: body }),
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000,
      retry: 0,
    }).json<unknown>();
  }
  async metadata() {
    return properties
      .parse(await this.request("?fields=sheets.properties"))
      .sheets.map((s) => s.properties);
  }
  async read(): Promise<Data> {
    const query = new URLSearchParams({
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "FORMATTED_STRING",
    });
    for (const table of Object.keys(columns)) query.append("ranges", `${table}!A:Z`);
    const result = ranges.parse(await this.request(`/values:batchGet?${query}`));
    const read = (index: number) => {
      const item = result.valueRanges[index];
      if (!item) throw new AppError("CONFIG", "시트 초기 설정을 실행하세요.");
      return item.values;
    };
    return decodeTables({
      Users: read(0),
      Admins: read(1),
      Lectures: read(2),
      Applications: read(3),
      AuditLogs: read(4),
      EmailJobs: read(5),
    });
  }
  async commit(changes: readonly Change[]): Promise<void> {
    if (!changes.length) return;
    const sheets = await this.metadata();
    const requests = changes.map((item) => {
      const sheet = sheets.find((s) => s.title === item.table);
      if (!sheet) throw new AppError("CONFIG", `시트가 없습니다: ${item.table}`);
      const rows = [
        { values: item.values.map((value) => ({ userEnteredValue: cellValue(value) })) },
      ];
      return item.row === 0
        ? { appendCells: { sheetId: sheet.sheetId, rows, fields: "userEnteredValue" } }
        : {
            updateCells: {
              start: { sheetId: sheet.sheetId, rowIndex: item.row - 1, columnIndex: 0 },
              rows,
              fields: "userEnteredValue",
            },
          };
    });
    try {
      await this.request(":batchUpdate", { requests });
    } catch (error) {
      if (error instanceof HTTPError && error.response.status >= 400 && error.response.status < 500)
        throw error;
      throw new UncertainWriteError();
    }
  }
  async initialize(): Promise<void> {
    const sheets = await this.metadata();
    const used = new Set(sheets.map((s) => s.sheetId));
    let nextId = 100;
    const requests: unknown[] = [];
    for (const table of Object.keys(columns)) {
      if (sheets.some((s) => s.title === table)) continue;
      const name = z
        .enum(["Users", "Admins", "Lectures", "Applications", "AuditLogs", "EmailJobs"])
        .parse(table);
      while (used.has(nextId)) nextId++;
      const id = nextId++;
      used.add(id);
      requests.push(
        {
          addSheet: {
            properties: { sheetId: id, title: name, gridProperties: { frozenRowCount: 1 } },
          },
        },
        {
          updateCells: {
            start: { sheetId: id, rowIndex: 0, columnIndex: 0 },
            rows: [
              {
                values: columns[name].map((value) => ({
                  userEnteredValue: { stringValue: value },
                })),
              },
            ],
            fields: "userEnteredValue",
          },
        },
      );
    }
    if (requests.length) await this.request(":batchUpdate", { requests });
    await this.read();
  }
}
