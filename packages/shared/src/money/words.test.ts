import { describe, expect, it } from 'vitest';
import { amountInWords, integerInWords } from './words';

const rupees = (r: number) => r * 100;

describe('amountInWords: examples from the spec', () => {
  it('writes ₹501 in all three languages', () => {
    expect(amountInWords(rupees(501), 'mr')).toBe('पाचशे एक रुपये फक्त');
    expect(amountInWords(rupees(501), 'hi')).toBe('पाँच सौ एक रुपये मात्र');
    expect(amountInWords(rupees(501), 'en')).toBe('Rupees Five Hundred One Only');
  });
});

describe('amountInWords: default amount chips', () => {
  const cases: Array<[number, string, string, string]> = [
    [101, 'एकशे एक रुपये फक्त', 'एक सौ एक रुपये मात्र', 'Rupees One Hundred One Only'],
    [251, 'दोनशे एक्कावन्न रुपये फक्त', 'दो सौ इक्यावन रुपये मात्र', 'Rupees Two Hundred Fifty One Only'],
    [1001, 'एक हजार एक रुपये फक्त', 'एक हज़ार एक रुपये मात्र', 'Rupees One Thousand One Only'],
    [2101, 'दोन हजार एकशे एक रुपये फक्त', 'दो हज़ार एक सौ एक रुपये मात्र', 'Rupees Two Thousand One Hundred One Only'],
  ];
  it.each(cases)('₹%i', (amount, mr, hi, en) => {
    expect(amountInWords(rupees(amount), 'mr')).toBe(mr);
    expect(amountInWords(rupees(amount), 'hi')).toBe(hi);
    expect(amountInWords(rupees(amount), 'en')).toBe(en);
  });
});

describe('amountInWords: Indian scale', () => {
  it('handles lakh', () => {
    expect(amountInWords(rupees(1_25_001), 'mr')).toBe('एक लाख पंचवीस हजार एक रुपये फक्त');
    expect(amountInWords(rupees(1_25_001), 'hi')).toBe('एक लाख पच्चीस हज़ार एक रुपये मात्र');
    expect(amountInWords(rupees(1_25_001), 'en')).toBe('Rupees One Lakh Twenty Five Thousand One Only');
    expect(amountInWords(rupees(10_00_000), 'mr')).toBe('दहा लाख रुपये फक्त');
    expect(amountInWords(rupees(10_00_000), 'hi')).toBe('दस लाख रुपये मात्र');
  });

  it('handles crore, including more than 99 crore', () => {
    expect(amountInWords(rupees(1_00_00_000), 'mr')).toBe('एक कोटी रुपये फक्त');
    expect(amountInWords(rupees(1_00_00_000), 'hi')).toBe('एक करोड़ रुपये मात्र');
    expect(amountInWords(rupees(1_00_00_000), 'en')).toBe('Rupees One Crore Only');
    expect(integerInWords(150_00_00_000, 'mr')).toBe('एकशे पन्नास कोटी');
    expect(integerInWords(150_00_00_000, 'en')).toBe('One Hundred Fifty Crore');
  });

  it('spells the largest 9-digit amount', () => {
    expect(integerInWords(99_99_99_999, 'mr')).toBe(
      'नव्व्याण्णव कोटी नव्व्याण्णव लाख नव्व्याण्णव हजार नऊशे नव्व्याण्णव',
    );
    expect(integerInWords(99_99_99_999, 'hi')).toBe(
      'निन्यानबे करोड़ निन्यानबे लाख निन्यानबे हज़ार नौ सौ निन्यानबे',
    );
  });
});

describe('amountInWords: hundreds and irregular numbers', () => {
  it('uses शंभर only for an exact hundred in Marathi', () => {
    expect(integerInWords(100, 'mr')).toBe('शंभर');
    expect(integerInWords(1100, 'mr')).toBe('एक हजार शंभर');
    expect(integerInWords(199, 'mr')).toBe('एकशे नव्व्याण्णव');
    expect(integerInWords(900, 'mr')).toBe('नऊशे');
  });

  it('uses the lookup tables for 1 to 99', () => {
    expect(integerInWords(21, 'mr')).toBe('एकवीस');
    expect(integerInWords(21, 'hi')).toBe('इक्कीस');
    expect(integerInWords(21, 'en')).toBe('Twenty One');
    expect(integerInWords(74, 'mr')).toBe('चौऱ्याहत्तर');
    expect(integerInWords(79, 'hi')).toBe('उन्यासी');
    expect(integerInWords(90, 'en')).toBe('Ninety');
  });

  it('never produces gaps or undefined words for 0 to 1,00,000', () => {
    const bad: string[] = [];
    for (const lang of ['mr', 'hi', 'en'] as const) {
      for (let n = 0; n <= 1_00_000; n += 1) {
        const words = integerInWords(n, lang);
        if (/undefined|\s{2}|^\s|\s$/.test(words)) bad.push(`${lang}:${n}:${words}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('amountInWords: singular, zero and paise', () => {
  it('uses the singular for one rupee', () => {
    expect(amountInWords(100, 'mr')).toBe('एक रुपया फक्त');
    expect(amountInWords(100, 'hi')).toBe('एक रुपया मात्र');
    expect(amountInWords(100, 'en')).toBe('Rupees One Only');
  });

  it('writes zero', () => {
    expect(amountInWords(0, 'mr')).toBe('शून्य रुपये फक्त');
    expect(amountInWords(0, 'en')).toBe('Rupees Zero Only');
  });

  it('adds paise when present', () => {
    expect(amountInWords(50150, 'mr')).toBe('पाचशे एक रुपये आणि पन्नास पैसे फक्त');
    expect(amountInWords(50150, 'hi')).toBe('पाँच सौ एक रुपये और पचास पैसे मात्र');
    expect(amountInWords(50150, 'en')).toBe('Rupees Five Hundred One and Fifty Paise Only');
    expect(amountInWords(50, 'en')).toBe('Fifty Paise Only');
  });

  it('rejects invalid amounts', () => {
    expect(() => amountInWords(-1, 'en')).toThrow();
    expect(() => amountInWords(10.5, 'en')).toThrow();
  });
});
