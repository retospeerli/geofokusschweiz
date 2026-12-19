/** Kartensymbole und Fotos in der gewünschten Druckauflösung vorbereiten. */
import { validateDimensions } from '../signaturen-memory-core.mjs';
import { $, selected } from '../basis/kontext.mjs';
import { jpegDataUrlBytes } from '../signaturen-memory-export.mjs';

export function getDimensions() {
  return validateDimensions($('mm').value, $('dpi').value);
}
export function dataUrlToBytes(data) {
  return jpegDataUrlBytes(data);
}
export async function imageFromBlob(blob) {
  const objectUrl = URL.createObjectURL(blob);
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      img.releaseMemory = () => URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Bild kann nicht dekodiert werden.'));
    };
    img.src = objectUrl;
  });
}
export async function loadBitmap(source) {
  const blob =
    source instanceof Blob
      ? source
      : await (async () => {
          const r = await fetch(source, {
            mode: 'cors',
            credentials: 'omit'
          });
          if (!r.ok) throw new Error('Bild konnte nicht geladen werden (HTTP ' + r.status + ').');
          return r.blob();
        })();
  // Chromium cannot decode SVG Blobs through createImageBitmap consistently.
  // A standard Image element supports SVG reliably for Canvas drawing.
  if (blob.type.includes('svg')) return imageFromBlob(blob);
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      return imageFromBlob(blob);
    }
  }
  return imageFromBlob(blob);
}
export function cropCanvas(bitmap, px, fit = 'cover') {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d', {
    alpha: false
  });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, px, px);
  const w = bitmap.width || bitmap.naturalWidth,
    h = bitmap.height || bitmap.naturalHeight;
  if (fit === 'contain') {
    const scale = Math.min((px * 0.92) / w, (px * 0.92) / h),
      ww = w * scale,
      hh = h * scale;
    ctx.drawImage(bitmap, (px - ww) / 2, (px - hh) / 2, ww, hh);
  } else {
    const s = Math.min(w, h);
    ctx.drawImage(bitmap, (w - s) / 2, (h - s) / 2, s, s, 0, 0, px, px);
  }
  return c.toDataURL('image/jpeg', 0.93);
}
export async function photoJpg(item, px) {
  const choice = selected.get(item.slug);
  if (!choice) throw new Error('Es fehlt das Foto für ' + item.label);
  const bitmap = await loadBitmap(choice.userBlob || choice.url);
  try {
    return cropCanvas(bitmap, px);
  } finally {
    bitmap.close?.();
    bitmap.releaseMemory?.();
  }
}
export async function symbolJpg(item, px) {
  const res = await fetch('./assets/memory_signaturen_set/' + item.symbol_file);
  if (!res.ok) throw new Error('Symbol fehlt: ' + item.label);
  const svg = (await res.text()).replace(/<text\b[^>]*>[\s\S]*?<\/text>/gi, '');
  const bitmap = await loadBitmap(
    new Blob([svg], {
      type: 'image/svg+xml'
    })
  );
  try {
    return cropCanvas(bitmap, px, 'contain');
  } finally {
    bitmap.close?.();
    bitmap.releaseMemory?.();
  }
}
