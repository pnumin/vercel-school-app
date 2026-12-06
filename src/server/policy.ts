import type { Data, Identity } from "./models.js";
import { AppError } from "./models.js";
export function isAdmin(data: Data, user: Identity): boolean {
  const matches = data.Admins.filter((a) => a.email === user.email);
  return matches.length === 1 && matches[0]?.is_active === true;
}
export function requireAdmin(data: Data, user: Identity): void {
  if (!isAdmin(data, user))
    throw new AppError("FORBIDDEN", "관리자 권한이 없습니다. Admins 등록 상태를 확인하세요.");
}
