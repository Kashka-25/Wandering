// Checks for the ticket-text function (ADR 0020), kept apart so they can be unit tested.

/** The same limit as attached ticket files (private-documents bucket). */
export const MAX_TICKET_BYTES = 10 * 1024 * 1024;
/** More text than any ticket needs; the rest is dropped. */
export const MAX_TEXT_CHARS = 50_000;

export class TicketInputError extends Error {}

/** Accepts only a PDF of a sensible size. */
export function checkPdf(bytes: Uint8Array): void {
  if (bytes.length === 0) throw new TicketInputError('Send the PDF ticket.');
  if (bytes.length > MAX_TICKET_BYTES) throw new TicketInputError('Tickets can be up to 10 MB.');
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  if (head !== '%PDF-') throw new TicketInputError('Only PDF tickets can be read.');
}

/** Joins the pages' text and trims it to what a ticket needs. */
export function tidyText(pages: string | readonly string[]): string {
  const text = typeof pages === 'string' ? pages : pages.join('\n');
  return text
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_TEXT_CHARS);
}
