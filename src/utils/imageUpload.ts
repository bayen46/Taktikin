const MAX_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB safety guard

export interface ProcessImageOptions {
  maxDimension: number;
  preserveAlpha: boolean;
  quality?: number;
}

/**
 * Reads and resizes a user-selected image file into a compact data URL
 * suitable for Canvas rendering and localStorage persistence on Android 8+.
 */
export function processUploadedImage(
  file: File,
  options: ProcessImageOptions
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type || !file.type.startsWith('image/')) {
      reject(new Error('Pilih file gambar yang valid (PNG, JPG, WebP, atau GIF).'));
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      reject(new Error('Ukuran gambar terlalu besar (maksimal 15 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('Gagal membaca file gambar. Coba pilih ulang.'));
    };
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('File gambar kosong atau tidak didukung.'));
        return;
      }

      const img = new Image();
      img.onerror = () => {
        reject(new Error('Format gambar tidak dapat dimuat oleh browser.'));
      };
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || img.width;
          const srcH = img.naturalHeight || img.height;
          if (!srcW || !srcH) {
            reject(new Error('Dimensi gambar tidak valid.'));
            return;
          }

          const maxDim = Math.max(128, options.maxDimension);
          const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
          const targetW = Math.max(1, Math.round(srcW * ratio));
          const targetH = Math.max(1, Math.round(srcH * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }

          if (options.preserveAlpha) {
            ctx.clearRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const isTransparentCandidate =
            options.preserveAlpha ||
            file.type === 'image/png' ||
            file.type === 'image/webp' ||
            file.type === 'image/gif';

          const quality = options.quality ?? (isTransparentCandidate ? 0.86 : 0.84);
          let outUrl: string;
          if (isTransparentCandidate) {
            outUrl = canvas.toDataURL('image/webp', quality);
            if (!outUrl.startsWith('data:image/webp')) {
              outUrl = canvas.toDataURL('image/png');
            }
          } else {
            outUrl = canvas.toDataURL('image/jpeg', quality);
          }

          // Keep original if it's already smaller and wasn't resized
          if (ratio === 1 && rawUrl.length < outUrl.length) {
            resolve(rawUrl);
          } else {
            resolve(outUrl);
          }
        } catch {
          reject(new Error('Gagal memproses gambar. Coba gunakan gambar lain.'));
        }
      };
      img.src = rawUrl;
    };

    reader.readAsDataURL(file);
  });
}
