import { cardFontStyle } from './cardFont';
import { CARD_H, CARD_W } from './rideImage';

/** Draw a card's SVG to a canvas and save it as a PNG, with browser APIs only (FR-18.2). */
export async function renderCardPng(svg: string): Promise<Blob> {
  const style = await cardFontStyle();
  const withFont = svg.replace('>', () => `>${style}`);
  const url = URL.createObjectURL(new Blob([withFont], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.width = CARD_W;
    img.height = CARD_H;
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    ctx.drawImage(img, 0, 0, CARD_W, CARD_H);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No PNG'))), 'image/png'),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
