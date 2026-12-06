import type { z } from "zod";
import type { Cell, Data, Table } from "./models.js";
import {
  AppError,
  adminRow,
  applicationRow,
  auditRow,
  columns,
  emailRow,
  lectureRow,
  userRow,
} from "./models.js";
export type Grid = readonly (readonly Cell[])[];
export type Tables = Readonly<Record<Table, Grid>>;
function decode<T extends z.ZodType>(table: Table, schema: T, grid: Grid): z.output<T>[] {
  const header = grid[0];
  if (!header || header.join("|") !== columns[table].join("|"))
    throw new AppError("CONFIG", `${table} 시트 헤더를 확인하세요.`);
  return grid.slice(1).flatMap((cells, i) => {
    if (cells.every((value) => value === "")) return [];
    const record = Object.fromEntries(columns[table].map((key, j) => [key, cells[j] ?? ""]));
    return [schema.parse({ ...record, _row: i + 2 })];
  });
}
export function decodeTables(raw: Tables): Data {
  return {
    Users: decode("Users", userRow, raw.Users),
    Admins: decode("Admins", adminRow, raw.Admins),
    Lectures: decode("Lectures", lectureRow, raw.Lectures),
    Applications: decode("Applications", applicationRow, raw.Applications),
    AuditLogs: decode("AuditLogs", auditRow, raw.AuditLogs),
    EmailJobs: decode("EmailJobs", emailRow, raw.EmailJobs),
  };
}
