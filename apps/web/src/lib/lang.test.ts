import { describe, expect, it } from 'vitest';
import { browserLang, pickLanguage, readSavedLang } from './lang';

describe('language choice', () => {
  it('prefers the saved choice, then the browser, then the mandal default', () => {
    expect(pickLanguage({ saved: 'hi', browser: 'en', fallback: 'mr' })).toBe('hi');
    expect(pickLanguage({ saved: null, browser: 'en', fallback: 'mr' })).toBe('en');
    expect(pickLanguage({ saved: null, browser: null, fallback: 'mr' })).toBe('mr');
  });

  it('understands browser language tags', () => {
    expect(browserLang(['mr-IN', 'en-US'])).toBe('mr');
    expect(browserLang(['ta-IN', 'hi'])).toBe('hi');
    expect(browserLang(['fr-FR', 'ta-IN'])).toBeNull();
  });

  it('ignores invalid saved values', () => {
    expect(readSavedLang({ getItem: () => 'fr' })).toBeNull();
    expect(readSavedLang({ getItem: () => 'mr' })).toBe('mr');
    expect(
      readSavedLang({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toBeNull();
  });
});
