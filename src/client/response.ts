import { z } from "zod";

const envelope = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), data: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export async function readApiResponse(response: Response): Promise<unknown> {
  const fallback =
    "서버 API가 정상 응답하지 않았습니다(HTTP " +
    response.status +
    "). Vercel Logs와 Production 환경변수를 확인하고 재배포하세요.";
  if (!(response.headers.get("Content-Type") ?? "").includes("application/json"))
    throw new ApiError(fallback, response.status);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new ApiError(fallback, response.status);
    throw error;
  }
  const result = envelope.safeParse(raw);
  if (!result.success) throw new ApiError(fallback, response.status);
  if (!result.data.ok) throw new ApiError(result.data.error, response.status);
  if (!response.ok) throw new ApiError(fallback, response.status);
  return result.data.data;
}
