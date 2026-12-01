import type { ApiErrorCode } from "../../../server/src/api.ts";

export type ClientError = ApiErrorCode | "offline" | "unreachable";
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ClientError; status: number };
export type Api = <T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown,
) => Promise<ApiResult<T>>;
