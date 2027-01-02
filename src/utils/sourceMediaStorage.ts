import { SourceAccessoryMediaKind } from '../types/vtuber';

const DB_NAME = 'taktikin_sources_db_v1';
const STORE_NAME = 'accessory_blobs';
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_ANIMATED_BYTES = 45 * 1024 * 1024; // 45 MB for GIF, WebM, MP4

export interface ProcessedSourceMedia {
  blob: Blob;
  mediaKind: SourceAccessoryMediaKind;
  mimeType: string;
  formatLabel: string;
  fileName: string;
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export function classifySourceFile(file: File): {
  mediaKind: SourceAccessoryMediaKind;
  mimeType: string;
  formatLabel: string;
} | null {
  const ext = getExtension(file.name);
  const type = (file.type || '').toLowerCase();

  if (type === 'video/webm' || ext === 'webm') {
    return { mediaKind: 'video', mimeType: 'video/webm', formatLabel: 'WEBM' };
  }
  if (type === 'video/mp4' || ext === 'mp4' || ext === 'm4v') {
    return { mediaKind: 'video', mimeType: 'video/mp4', formatLabel: 'MP4' };
  }
  if (type === 'image/gif' || ext === 'gif') {
    return { mediaKind: 'gif', mimeType: 'image/gif', formatLabel: 'GIF' };
  }
  if (type === 'image/png' || ext === 'png') {
    return { mediaKind: 'image', mimeType: 'image/png', formatLabel: 'PNG' };
  }
  if (type === 'image/webp' || ext === 'webp') {
    return { mediaKind: 'image', mimeType: 'image/webp', formatLabel: 'WEBP' };
  }
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    ext === 'jpg' ||
    ext === 'jpeg' ||
    ext === 'jgo'
  ) {
    return { mediaKind: 'image', mimeType: 'image/jpeg', formatLabel: 'JPG' };
  }

  return null;
}

function optimizeStaticImageBlob(file: File, mimeType: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Format gambar tidak dapat dimuat oleh browser.'));
    };
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Dimensi gambar tidak valid.'));
          return;
        }

        const maxDim = 1440;
        const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
        if (ratio === 1 && file.size <= 2 * 1024 * 1024) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        const targetW = Math.max(1, Math.round(srcW * ratio));
        const targetH = Math.max(1, Math.round(srcH * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }

        const preserveAlpha = mimeType === 'image/png' || mimeType === 'image/webp';
        if (preserveAlpha) {
          ctx.clearRect(0, 0, targetW, targetH);
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const outMime = preserveAlpha ? 'image/webp' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            if (ratio === 1 && file.size <= blob.size) {
              resolve(file);
            } else {
              resolve(blob);
            }
          },
          outMime,
          0.88
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.src = objectUrl;
  });
}

export async function processSourceMediaFile(file: File): Promise<ProcessedSourceMedia> {
  const info = classifySourceFile(file);
  if (!info) {
    throw new Error('Format belum didukung. Gunakan JPG, PNG, GIF, WebM, atau MP4.');
  }

  const maxBytes = info.mediaKind === 'image' ? MAX_IMAGE_BYTES : MAX_ANIMATED_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      info.mediaKind === 'image'
        ? 'Ukuran gambar terlalu besar (maksimal 15 MB).'
        : 'Ukuran GIF/Video terlalu besar (maksimal 45 MB).'
    );
  }

  const blob =
    info.mediaKind === 'image' ? await optimizeStaticImageBlob(file, info.mimeType) : file;

  return {
    blob,
    mediaKind: info.mediaKind,
    mimeType: blob.type || info.mimeType,
    formatLabel: info.formatLabel,
    fileName: file.name,
  };
}

function openSourcesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan media.'));
  });
}

export async function saveAccessoryBlob(slotId: string, blob: Blob): Promise<void> {
  const db = await openSourcesDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan file media.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteAccessoryBlob(slotId: string): Promise<void> {
  const db = await openSourcesDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Gagal menghapus file media.'));
    });
  } finally {
    db.close();
  }
}

export async function loadAllAccessoryBlobs(): Promise<Record<string, Blob>> {
  const db = await openSourcesDb();
  try {
    return await new Promise<Record<string, Blob>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const out: Record<string, Blob> = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(out);
          return;
        }
        if (typeof cursor.key === 'string' && cursor.value instanceof Blob) {
          out[cursor.key] = cursor.value;
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error || new Error('Gagal membaca media tersimpan.'));
    });
  } finally {
    db.close();
  }
}
