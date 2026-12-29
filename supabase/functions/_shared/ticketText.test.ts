import { describe, expect, it } from 'vitest';
import { checkPdf, MAX_TEXT_CHARS, TicketInputError, tidyText } from './ticketText';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('checkPdf', () => {
  it('accepts a PDF', () => {
    expect(() => checkPdf(bytes('%PDF-1.7\n...'))).not.toThrow();
  });

  it('refuses anything else, and empty or huge files', () => {
    expect(() => checkPdf(bytes('\xff\xd8\xff jpeg'))).toThrow(TicketInputError);
    expect(() => checkPdf(new Uint8Array())).toThrow('Send the PDF ticket.');
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(bytes('%PDF-'));
    expect(() => checkPdf(big)).toThrow('up to 10 MB');
  });
});

describe('tidyText', () => {
  it('joins pages and squeezes spacing', () => {
    expect(tidyText(['EY 22   LIS\t\tAUH', '\n\n\n\nTotal'])).toBe('EY 22 LIS AUH\n\nTotal');
  });

  it('keeps at most the text a ticket needs', () => {
    expect(tidyText('x'.repeat(MAX_TEXT_CHARS + 10))).toHaveLength(MAX_TEXT_CHARS);
  });
});
