import { describe, expect, it } from 'vitest';
import { loadAllTranslations, type TranslationTree } from './index';

/** Flattens {"a":{"b":"x"}} to ["a.b"]. */
function keysOf(tree: TranslationTree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`),
  );
}

describe('translations', () => {
  it('have the same keys in Marathi, Hindi and English', async () => {
    const all = await loadAllTranslations();
    for (const ns of Object.keys(all.en) as Array<keyof typeof all.en>) {
      const english = keysOf(all.en[ns]).sort();
      expect(keysOf(all.mr[ns]).sort(), `mr/${ns}`).toEqual(english);
      expect(keysOf(all.hi[ns]).sort(), `hi/${ns}`).toEqual(english);
    }
  });

  it('have no empty strings', async () => {
    const all = await loadAllTranslations();
    for (const lang of ['mr', 'hi', 'en'] as const) {
      for (const [ns, tree] of Object.entries(all[lang])) {
        const json = JSON.stringify(tree);
        expect(json.includes('""'), `${lang}/${ns}`).toBe(false);
      }
    }
  });
});
