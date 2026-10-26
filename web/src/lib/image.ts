/**
 * Comprime imagens no navegador antes do envio (redimensiona e converte para WebP),
 * reduzindo o peso das páginas públicas. GIFs e vídeos são enviados sem alteração.
 */
export async function compressImage(file: File, maxSize = 2000, quality = 0.84): Promise<{ file: File; width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return { file };
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', quality));
    if (!blob || (blob.size >= file.size && scale === 1)) return { file, width: w, height: h };
    return { file: new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }), width: w, height: h };
  } catch {
    return { file };
  }
}
