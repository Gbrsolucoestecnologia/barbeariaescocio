import { useEffect, useState } from 'react';

const cache = new Map<string, Promise<string>>();

/**
 * Logomarcas enviadas em JPG com fundo preto: gera, no navegador, uma versão com transparência real
 * (alfa = brilho do pixel, cor "despremultiplicada"), preservando cromados e o feixe vermelho.
 * Só atua quando os cantos da imagem são pretos e opacos; PNGs transparentes são usados como estão.
 */
function keyOutBlack(url: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const max = 1400;
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h);
        const px = data.data;
        const at = (x: number, y: number) => (y * w + x) * 4;
        const corners = [at(2, 2), at(w - 3, 2), at(2, h - 3), at(w - 3, h - 3)];
        const darkOpaqueBg = corners.every((i) => px[i + 3] > 250 && Math.max(px[i], px[i + 1], px[i + 2]) < 28);
        if (!darkOpaqueBg) return resolve(url);
        for (let i = 0; i < px.length; i += 4) {
          const m = Math.max(px[i], px[i + 1], px[i + 2]);
          // limiar suave: ruído de compressão do JPG (quase preto) vira transparente
          const a = m < 14 ? 0 : Math.min(255, Math.round(((m - 14) / (255 - 14)) * 255 * 1.08));
          if (a === 0) {
            px[i + 3] = 0;
            continue;
          }
          const k = 255 / Math.max(a, 1);
          px[i] = Math.min(255, px[i] * k);
          px[i + 1] = Math.min(255, px[i + 1] * k);
          px[i + 2] = Math.min(255, px[i + 2] * k);
          px[i + 3] = a;
        }
        ctx.putImageData(data, 0, 0);
        canvas.toBlob((b) => resolve(b ? URL.createObjectURL(b) : url), 'image/png');
      } catch {
        resolve(url); // imagem de outra origem ou erro: usa a original
      }
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
}

export function keyedLogo(url: string) {
  if (!cache.has(url)) cache.set(url, keyOutBlack(url));
  return cache.get(url)!;
}

/** URL pronta para exibir a logomarca (transparente). `null` enquanto processa. */
export function useKeyedLogo(url: string | undefined): string | null {
  const [out, setOut] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setOut(null);
    let alive = true;
    setOut(null);
    keyedLogo(url).then((u) => alive && setOut(u));
    return () => {
      alive = false;
    };
  }, [url]);
  return out;
}
