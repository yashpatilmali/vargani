// Mandal and campaign names are stored in Devanagari (shown for mr and hi) and English.
import type { Lang } from './constants';
import type { BilingualName } from './types';

export function nameFor(name: BilingualName, lang: Lang | string): string {
  return lang === 'en' ? name.en : name.deva;
}
