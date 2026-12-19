/** Extract an Ivorian plate candidate from OCR text without accepting arbitrary prose. */
export function extractPlateCandidate(text: string): string | null {
  const clean = text.toUpperCase().replace(/\s+/g, ' ').trim();
  const patterns = [
    /\b\d{3,4}\s*[A-Z]{1,3}\s*\d{1,3}\b/g,
    /\b\d{3,4}\s+CI\s+\d{1,3}\b/g,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match?.[0]) return match[0].replace(/\s+/g, ' ').trim();
  }
  return null;
}

/**
 * Tesseract is deliberately loaded on demand. Its first run may download the
 * worker/language model; failure is handled by the scanner's manual fallback.
 */
export async function recognizePlate(canvas: HTMLCanvasElement): Promise<string | null> {
  const Tesseract = await import('tesseract.js');
  const result = await Tesseract.recognize(canvas, 'eng', {
    logger: () => undefined,
  });
  return extractPlateCandidate(result.data.text);
}
