import * as FileSystem from 'expo-file-system/legacy';
import { apiFetch } from './api';

const CLOUD = 'dtwvkmgz8';
const PRESET = 'beatmatch_mixes';
const CHUNK = 6 * 1024 * 1024;
const CLOUDINARY_MAX = 100 * 1024 * 1024;

export type MixKind = 'audio' | 'video';
export interface UploadConfig { r2: boolean; maxBytes: number }

/** Asks the server which storage is live. Without R2 env vars the wall is Cloudinary's 100 MB cap. */
export async function getUploadConfig(): Promise<UploadConfig> {
  try {
    const c = await apiFetch<UploadConfig>('/api/mixes/upload-config', { authRequired: false });
    if (c && typeof c.maxBytes === 'number') return { r2: !!c.r2, maxBytes: c.maxBytes };
  } catch (_) {}
  return { r2: false, maxBytes: CLOUDINARY_MAX };
}

export function formatLimit(bytes: number): string {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(0)} GB` : `${Math.round(bytes / 1024 / 1024)} MB`;
}

export function oversizeMessage(bytes: number, cfg: UploadConfig, kind: MixKind = 'audio'): string {
  const mb = Math.round(bytes / 1024 / 1024);
  const tip = kind === 'audio'
    ? 'Export the mix as a 192 kbps MP3 (about 85 MB per hour) and upload that.'
    : 'Export the video at 720p or lower and upload that.';
  return `This file is ${mb} MB. The limit is ${formatLimit(cfg.maxBytes)}. ${tip}`;
}

function makeUploadId(): string {
  let id = '';
  for (let i = 0; i < 32; i++) id += Math.floor(Math.random() * 16).toString(16);
  return `${Date.now().toString(16)}${id}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Copies one slice of the source into chunkUri. Returns false when the slice is empty (end of file). */
async function writeChunk(fileUri: string, chunkUri: string, start: number, length: number): Promise<boolean> {
  const b64 = await FileSystem.readAsStringAsync(fileUri, {
    encoding: FileSystem.EncodingType.Base64, position: start, length,
  });
  if (!b64) return false;
  await FileSystem.writeAsStringAsync(chunkUri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return true;
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let tries = 0;
  for (;;) {
    try { return await fn(); } catch (err) {
      if (++tries >= 3) throw err;
      await sleep(1500 * tries);
    }
  }
}

async function cloudinaryChunked(fileUri: string, total: number, onProgress: (pct: number) => void): Promise<string> {
  if (!total) throw new Error('Could not read the file size. Pick the file again from the Files app.');
  const uploadId = makeUploadId();
  const chunkUri = `${FileSystem.cacheDirectory}mix-chunk-${uploadId}.bin`;
  let last: any = null;
  try {
    for (let start = 0; start < total; start += CHUNK) {
      const end = Math.min(start + CHUNK, total) - 1;
      await writeChunk(fileUri, chunkUri, start, end - start + 1);
      last = await withRetry(async () => {
        const r = await FileSystem.uploadAsync(`https://api.cloudinary.com/v1_1/${CLOUD}/auto/upload`, chunkUri, {
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          fieldName: 'file',
          mimeType: 'application/octet-stream',
          parameters: { upload_preset: PRESET },
          headers: { 'X-Unique-Upload-Id': uploadId, 'Content-Range': `bytes ${start}-${end}/${total}` },
        });
        let data: any = {};
        try { data = JSON.parse(r.body); } catch (_) {}
        if (r.status < 200 || r.status >= 300) {
          throw new Error(data?.error?.message ? `Upload failed: ${data.error.message}` : `Upload failed (${r.status})`);
        }
        return data;
      });
      onProgress(Math.min(99, Math.round(((end + 1) / total) * 100)));
    }
  } finally {
    FileSystem.deleteAsync(chunkUri, { idempotent: true }).catch(() => {});
  }
  const url = last?.secure_url || last?.url;
  if (!url) throw new Error('Upload finished but no file link came back. Please try again.');
  return url;
}

async function r2Multipart(
  fileUri: string, total: number, name: string, contentType: string, kind: MixKind,
  maxBytes: number, onProgress: (pct: number) => void,
): Promise<string> {
  const start = await apiFetch<{ key: string; uploadId: string; partSize: number; urls: string[] }>(
    '/api/mixes/r2/start',
    // Unknown size: ask for the most parts the server allows and stop at end of file.
    { method: 'POST', body: JSON.stringify({ filename: name, contentType, size: total || maxBytes, kind }) },
  );
  const chunkUri = `${FileSystem.cacheDirectory}mix-part-${makeUploadId()}.bin`;
  const parts: { partNumber: number; etag: string }[] = [];
  try {
    for (let i = 0; i < start.urls.length; i++) {
      const from = i * start.partSize;
      const len = total ? Math.min(start.partSize, total - from) : start.partSize;
      if (len <= 0) break;
      const had = await writeChunk(fileUri, chunkUri, from, len);
      if (!had) break;
      const etag = await withRetry(async () => {
        const r = await FileSystem.uploadAsync(start.urls[i], chunkUri, {
          httpMethod: 'PUT', uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        });
        if (r.status < 200 || r.status >= 300) throw new Error(`Upload failed (${r.status}). Please try again.`);
        const h = r.headers || {};
        const key = Object.keys(h).find((k) => k.toLowerCase() === 'etag');
        const v = key ? String(h[key]) : '';
        if (!v) throw new Error('Upload failed: storage returned no part receipt.');
        return v;
      });
      parts.push({ partNumber: i + 1, etag });
      onProgress(total ? Math.min(99, Math.round(((from + len) / total) * 100)) : Math.min(95, 5 + i * 5));
    }
    if (parts.length === 0) throw new Error('That file looks empty. Pick another file.');
    const done = await apiFetch<{ ref: string }>('/api/mixes/r2/complete', {
      method: 'POST', body: JSON.stringify({ key: start.key, uploadId: start.uploadId, parts }),
    });
    if (!done?.ref) throw new Error('Upload finished but no file link came back. Please try again.');
    return done.ref;
  } catch (e) {
    apiFetch('/api/mixes/r2/abort', { method: 'POST', body: JSON.stringify({ key: start.key, uploadId: start.uploadId }) }).catch(() => {});
    throw e;
  } finally {
    FileSystem.deleteAsync(chunkUri, { idempotent: true }).catch(() => {});
  }
}

/**
 * Uploads a local mix (audio or video). Uses R2 multipart (up to the server's maxBytes) when the
 * server has it configured, otherwise Cloudinary chunks (100 MB cap). Returns the stored file reference.
 */
export async function uploadMix(
  fileUri: string, total: number, name: string, mimeType: string | undefined, kind: MixKind,
  cfg: UploadConfig, onProgress: (pct: number) => void,
): Promise<string> {
  // Trust the file on disk over the picker's reported size (pickers misreport, often as 0).
  try {
    const onDisk = ((await FileSystem.getInfoAsync(fileUri)) as any)?.size;
    if (onDisk > 0) total = onDisk;
  } catch (_) { /* keep the reported size */ }
  if (total && total > cfg.maxBytes) throw new Error(oversizeMessage(total, cfg, kind));
  onProgress(0);
  const url = cfg.r2
    ? await r2Multipart(fileUri, total, name, mimeType || (kind === 'video' ? 'video/mp4' : 'audio/mpeg'), kind, cfg.maxBytes, onProgress)
    : await cloudinaryChunked(fileUri, total, onProgress);
  onProgress(100);
  return url;
}

/** Best-effort poster upload (small JPEG). Returns an https URL or null; never blocks the mix. */
export async function uploadThumbnail(localUri: string): Promise<string | null> {
  try {
    const r = await FileSystem.uploadAsync(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, localUri, {
      httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.MULTIPART, fieldName: 'file',
      mimeType: 'image/jpeg', parameters: { upload_preset: PRESET },
    });
    const d = JSON.parse(r.body);
    return r.status >= 200 && r.status < 300 && typeof d.secure_url === 'string' ? d.secure_url : null;
  } catch (_) { return null; }
}
