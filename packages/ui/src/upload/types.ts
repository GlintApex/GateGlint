/**
 * 上传函数：由 App 注入；通过 onProgress 回报 0-100 的进度；signal 被 abort 时应中止请求。
 * 头像 / Logo 传入的 blob 以 `blob.type` 为准：通常是 `image/webp`，浏览器不支持 WebP 编码时回退为 `image/png`；
 * 服务端应据此选择扩展名与 Content-Type，不要假定一定是 WebP。
 */
export type UploadFn = (file: Blob, onProgress: (pct: number) => void, signal: AbortSignal) => Promise<{ url: string }>;

/** 可选：把 upload 抛出的错误转成给用户看的具体原因（如"图片不能超过 5MB"）；返回空则显示通用的"上传失败" */
export type UploadErrorFormatter = (err: unknown) => string | null | undefined;
