// Amount in words for receipts, in Marathi, Hindi and English, using the Indian scale
// (hundred, thousand, lakh, crore).
//
// Marathi and Hindi numbers from 1 to 99 are irregular (21 is "एकवीस" / "इक्कीस", not "twenty-one"),
// so they come from lookup tables instead of rules. Spellings follow common usage; ask a native
// speaker to review these tables if a mandal reports a different spelling.
//
// Examples:
//   amountInWords(50100, 'mr') -> "पाचशे एक रुपये फक्त"
//   amountInWords(50100, 'hi') -> "पाँच सौ एक रुपये मात्र"
//   amountInWords(50100, 'en') -> "Rupees Five Hundred One Only"

import type { Lang } from '../constants';
import { assertPaise } from './paise';

// prettier-ignore
const MR_0_99 = [
  'शून्य', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ',
  'दहा', 'अकरा', 'बारा', 'तेरा', 'चौदा', 'पंधरा', 'सोळा', 'सतरा', 'अठरा', 'एकोणीस',
  'वीस', 'एकवीस', 'बावीस', 'तेवीस', 'चोवीस', 'पंचवीस', 'सव्वीस', 'सत्तावीस', 'अठ्ठावीस', 'एकोणतीस',
  'तीस', 'एकतीस', 'बत्तीस', 'तेहेतीस', 'चौतीस', 'पस्तीस', 'छत्तीस', 'सदतीस', 'अडतीस', 'एकोणचाळीस',
  'चाळीस', 'एक्केचाळीस', 'बेचाळीस', 'त्रेचाळीस', 'चव्वेचाळीस', 'पंचेचाळीस', 'सेहेचाळीस', 'सत्तेचाळीस', 'अठ्ठेचाळीस', 'एकोणपन्नास',
  'पन्नास', 'एक्कावन्न', 'बावन्न', 'त्रेपन्न', 'चोपन्न', 'पंचावन्न', 'छप्पन्न', 'सत्तावन्न', 'अठ्ठावन्न', 'एकोणसाठ',
  'साठ', 'एकसष्ट', 'बासष्ट', 'त्रेसष्ट', 'चौसष्ट', 'पासष्ट', 'सहासष्ट', 'सदुसष्ट', 'अडुसष्ट', 'एकोणसत्तर',
  'सत्तर', 'एक्काहत्तर', 'बाहत्तर', 'त्र्याहत्तर', 'चौऱ्याहत्तर', 'पंच्याहत्तर', 'शहात्तर', 'सत्याहत्तर', 'अठ्ठ्याहत्तर', 'एकोणऐंशी',
  'ऐंशी', 'एक्क्याऐंशी', 'ब्याऐंशी', 'त्र्याऐंशी', 'चौऱ्याऐंशी', 'पंच्याऐंशी', 'शहाऐंशी', 'सत्त्याऐंशी', 'अठ्ठ्याऐंशी', 'एकोणनव्वद',
  'नव्वद', 'एक्क्याण्णव', 'ब्याण्णव', 'त्र्याण्णव', 'चौऱ्याण्णव', 'पंच्याण्णव', 'शहाण्णव', 'सत्त्याण्णव', 'अठ्ठ्याण्णव', 'नव्व्याण्णव',
];

// prettier-ignore
const HI_0_99 = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानबे', 'बानबे', 'तिरानबे', 'चौरानबे', 'पंचानबे', 'छियानबे', 'सत्तानबे', 'अट्ठानबे', 'निन्यानबे',
];

// prettier-ignore
const EN_0_19 = [
  'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const SCALE = {
  mr: { thousand: 'हजार', lakh: 'लाख', crore: 'कोटी' },
  hi: { thousand: 'हज़ार', lakh: 'लाख', crore: 'करोड़' },
  en: { thousand: 'Thousand', lakh: 'Lakh', crore: 'Crore' },
} as const;

/** Words for 0 to 99. */
function below100(n: number, lang: Lang): string {
  if (lang === 'mr') return MR_0_99[n]!;
  if (lang === 'hi') return HI_0_99[n]!;
  if (n < 20) return EN_0_19[n]!;
  const tens = EN_TENS[Math.floor(n / 10)]!;
  const ones = n % 10;
  return ones === 0 ? tens : `${tens} ${EN_0_19[ones]}`;
}

/** Words for 1 to 999. */
function below1000(n: number, lang: Lang): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return below100(rest, lang);

  let hundredsWord: string;
  if (lang === 'mr') {
    // Marathi says "शंभर" for exactly 100, but "एकशे एक" for 101 and "पाचशे" for 500.
    hundredsWord = hundreds === 1 && rest === 0 ? 'शंभर' : `${MR_0_99[hundreds]}शे`;
  } else if (lang === 'hi') {
    hundredsWord = `${HI_0_99[hundreds]} सौ`;
  } else {
    hundredsWord = `${EN_0_19[hundreds]} Hundred`;
  }
  return rest === 0 ? hundredsWord : `${hundredsWord} ${below100(rest, lang)}`;
}

/** Words for any non-negative safe integer, using lakh and crore grouping. */
export function integerInWords(n: number, lang: Lang): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('n must be a non-negative integer');
  if (n === 0) return below100(0, lang);

  const crore = Math.floor(n / 1_00_00_000);
  let rest = n % 1_00_00_000;
  const lakh = Math.floor(rest / 1_00_000);
  rest %= 1_00_000;
  const thousand = Math.floor(rest / 1000);
  const below = rest % 1000;

  const parts: string[] = [];
  // The crore count can itself be large (for example 150 crore), so it is spelled recursively.
  if (crore > 0) parts.push(`${integerInWords(crore, lang)} ${SCALE[lang].crore}`);
  if (lakh > 0) parts.push(`${below100(lakh, lang)} ${SCALE[lang].lakh}`);
  if (thousand > 0) parts.push(`${below100(thousand, lang)} ${SCALE[lang].thousand}`);
  if (below > 0) parts.push(below1000(below, lang));
  return parts.join(' ');
}

/**
 * The amount as it appears on a receipt, in the donor's language.
 * Paise are included only when the amount has them.
 */
export function amountInWords(paise: number, lang: Lang): string {
  assertPaise(paise);
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;

  if (lang === 'en') {
    const paisePart = remainder ? `${below100(remainder, 'en')} Paise` : '';
    if (rupees === 0 && remainder) return `${paisePart} Only`;
    return `Rupees ${integerInWords(rupees, 'en')}${paisePart ? ` and ${paisePart}` : ''} Only`;
  }

  const rupeeWord = rupees === 1 ? 'रुपया' : 'रुपये';
  const joiner = lang === 'mr' ? 'आणि' : 'और';
  const ending = lang === 'mr' ? 'फक्त' : 'मात्र';
  const paisePart = remainder ? `${below100(remainder, lang)} पैसे` : '';

  if (rupees === 0 && remainder) return `${paisePart} ${ending}`;
  const rupeePart = `${integerInWords(rupees, lang)} ${rupeeWord}`;
  return paisePart ? `${rupeePart} ${joiner} ${paisePart} ${ending}` : `${rupeePart} ${ending}`;
}
