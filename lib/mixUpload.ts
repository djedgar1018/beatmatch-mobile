import * as FileSystem from 'expo-file-system/legacy';

const CLOUD = 'dtwvkmgz8';
const PRESET = 'beatmatch_mixes';
const CHUNK = 6 * 1024 * 1024;
export const MAX_MIX_BYTES = 100 * 1024 * 1024;

export function oversizeMessage(bytes: number): string {
  const mb = (bytes / 1024 / 1024).toFixed(0);
  return `This file is ${mb} MB. The limit is 100 MB. Export the mix as a 192 kbps MP3 (about 85 MB per hour) and upload that.`;
}

function makeUploadId(): string {
  let id = '';
  for (let i = 0; i < 32; i++) id += Math.floor(Math.random() * 16).toString(16);
  return `${Date.now().toString(16)}${id}`;
}

function sendChunk(
  chunkUri: string,
  uploadId: string,
  start: number,
  end: number,
  total: number,
  onBytes: (loaded: number) => void,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (e: any) => {
      if (e.lengthComputable) onBytes(start + e.loaded);
    };
    xhr.onload = () => {
      let data: any = {};
      try { data = JSON.parse(xhr.responseText); } catch (_) {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data?.error?.message ? `Upload failed: ${data.error.message}` : `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Network error. Check your connection and try again.'));
    const fd = new FormData();
    fd.append('upload_preset', PRESET);
    fd.append('file', { uri: chunkUri, name: 'chunk.bin', type: 'application/octet-stream' } as any);
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD}/auto/upload`);
    xhr.setRequestHeader('X-Unique-Upload-Id', uploadId);
    xhr.setRequestHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    xhr.send(fd);
  });
}

/** Uploads a local audio file to Cloudinary in 6 MB chunks. Returns the final secure_url. */
export async function uploadMixChunked(
  fileUri: string,
  total: number,
  onProgress: (pct: number) => void,
): Promise<string> {
  if (total > MAX_MIX_BYTES) throw new Error(oversizeMessage(total));
  const uploadId = makeUploadId();
  const chunkUri = `${FileSystem.cacheDirectory}mix-chunk-${uploadId}.bin`;
  let last: any = null;
  try {
    for (let start = 0; start < total; start += CHUNK) {
      const end = Math.min(start + CHUNK, total) - 1;
      const b64 = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.Base64,
        position: start,
        length: end - start + 1,
      });
      await FileSystem.writeAsStringAsync(chunkUri, b64, { encoding: FileSystem.EncodingType.Base64 });
      let tries = 0;
      for (;;) {
        try {
          last = await sendChunk(chunkUri, uploadId, start, end, total, (loaded) =>
            onProgress(Math.min(99, Math.round((loaded / total) * 100))));
          break;
        } catch (err) {
          if (++tries >= 3) throw err;
          await new Promise((r) => setTimeout(r, 1500 * tries));
        }
      }
      onProgress(Math.min(99, Math.round(((end + 1) / total) * 100)));
    }
  } finally {
    FileSystem.deleteAsync(chunkUri, { idempotent: true }).catch(() => {});
  }
  const url = last?.secure_url || last?.url;
  if (!url) throw new Error('Upload finished but no file link came back. Please try again.');
  onProgress(100);
  return url;
}
