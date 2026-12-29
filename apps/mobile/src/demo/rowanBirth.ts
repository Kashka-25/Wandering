import type { BirthChartInput } from '@wandering/local-data';
import { checkBirth, emptyForm, type BirthForm } from '@/features/celestial/birthDetails';

/**
 * Rowan Avery's birth details, for the Celestial Atlas in the web demo. Fictional, like the rest of
 * Rowan: Edinburgh, 12 March 1991, 07:42 (GMT, before British Summer Time began that year).
 */
export const ROWAN_BIRTH: BirthForm = {
  ...emptyForm,
  place: { name: 'Edinburgh, Scotland', lat: 55.9533, lng: -3.1883 },
  date: '1991-03-12',
  time: '07:42',
};

export function rowanBirthInput(): BirthChartInput {
  const c = checkBirth(ROWAN_BIRTH);
  if (c.status !== 'ready') throw new Error(`Rowan's birth details don't check: ${c.status}`);
  return c.input;
}
