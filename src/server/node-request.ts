import type { IncomingMessage } from "node:http";
import { z } from "zod";

const LIMIT = 32768;
type PlatformRequest = IncomingMessage & { readonly body?: unknown; rawBody?: unknown };
export class BodyReadError extends Error {
  constructor(
    readonly status: 400 | 408 | 413,
    message: string,
  ) {
    super(message);
    this.name = "BodyReadError";
  }
}
function bounded(buffer: Buffer): Buffer {
  if (buffer.length > LIMIT) throw new BodyReadError(413, "요청이 너무 큽니다.");
  return buffer;
}
function readStream(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const cleanup = () => {
      clearTimeout(timer);
      request.off("data", onData);
      request.off("end", onEnd);
      request.off("error", onError);
      request.off("aborted", onAborted);
    };
    const fail = (error: BodyReadError) => {
      cleanup();
      request.pause();
      reject(error);
    };
    const onData = (chunk: unknown) => {
      if (!(Buffer.isBuffer(chunk) || typeof chunk === "string")) {
        fail(new BodyReadError(400, "요청 본문 형식을 확인하세요."));
        return;
      }
      const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += value.length;
      if (size > LIMIT) {
        fail(new BodyReadError(413, "요청이 너무 큽니다."));
        return;
      }
      chunks.push(value);
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(chunks));
    };
    const onError = () => fail(new BodyReadError(400, "요청 본문을 읽지 못했습니다."));
    const onAborted = () => fail(new BodyReadError(400, "요청 전송이 중단되었습니다."));
    const timer = setTimeout(
      () => fail(new BodyReadError(408, "요청 본문 수신 시간이 초과되었습니다. 다시 시도하세요.")),
      5000,
    );
    request.on("data", onData);
    request.once("end", onEnd);
    request.once("error", onError);
    request.once("aborted", onAborted);
    if (request.readableEnded) onEnd();
  });
}
export async function prepareRequestBody(request: PlatformRequest): Promise<void> {
  if (request.method === "GET" || request.method === "HEAD") return;
  if (Buffer.isBuffer(request.rawBody)) {
    bounded(request.rawBody);
    return;
  }
  if (typeof request.rawBody === "string") {
    request.rawBody = bounded(Buffer.from(request.rawBody));
    return;
  }
  if (request.body !== undefined) {
    const cached = request.body;
    const parsed =
      Buffer.isBuffer(cached) || typeof cached === "string" ? null : z.json().safeParse(cached);
    if (parsed && !parsed.success) throw new BodyReadError(400, "요청 본문 형식을 확인하세요.");
    const body = Buffer.isBuffer(cached)
      ? cached
      : Buffer.from(typeof cached === "string" ? cached : JSON.stringify(parsed?.data));
    request.rawBody = bounded(body);
    return;
  }
  const length = request.headers["content-length"];
  if (typeof length === "string" && (!/^\d+$/.test(length) || Number(length) > LIMIT))
    throw new BodyReadError(413, "요청 크기를 확인하세요.");
  const empty =
    length === "0" || (length === undefined && request.headers["transfer-encoding"] === undefined);
  if (empty) {
    request.rawBody = Buffer.alloc(0);
    return;
  }
  if (request.readableEnded)
    throw new BodyReadError(400, "요청 본문을 다시 읽을 수 없습니다. 다시 시도하세요.");
  request.rawBody = bounded(await readStream(request));
}
