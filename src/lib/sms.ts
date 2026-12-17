/**
 * Sending texts from Canadian monthly numbers: who can send, to whom, how many parts, what it costs.
 * Pure helpers here are shared with the browser (counter and price preview); sending is in sms-service.ts.
 */

/** Canadian geographic area codes (NANP). Texts go only to these for now. */
const CA_AREA_CODES = new Set([
  "204", "226", "236", "249", "250", "257", "263", "289", "306", "343", "354", "365", "367", "368", "382",
  "403", "416", "418", "428", "431", "437", "438", "450", "468", "474", "506", "514", "519", "548", "579",
  "581", "584", "587", "604", "613", "639", "647", "672", "683", "705", "709", "742", "753", "778", "780",
  "782", "807", "819", "825", "867", "873", "879", "902", "905", "942",
]);

export const SMS_MAX_PARTS = 4;
export const SMS_SENDING_COUNTRIES = ["CA"] as const;

export function canSendFrom(country: string) {
  return (SMS_SENDING_COUNTRIES as readonly string[]).includes(country);
}

/** North American numbers that aren't in the US or Canada: the Caribbean and Bermuda. */
const NANP_OTHER = new Set([
  "242", "246", "264", "268", "284", "345", "441", "473", "649", "658", "664", "721", "758", "767", "784",
  "809", "829", "849", "868", "869", "876",
]);
/** Not a person's phone: toll-free, premium, and non-geographic codes. */
const NANP_SPECIAL = /^(8(00|33|44|55|66|77|88)|900|5(00|2[1-9]|3[0-3]|44|66|77|88)|6(00|22|33|44|55|77|88)|7(00|10)|[2-9]11)$/;

function nanpTen(input: string) {
  const digits = input.replace(/[^\d]/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 && /^[2-9]\d{2}[2-9]\d{6}$/.test(ten) ? ten : null;
}

/** "+1 (416) 555-0142", "416 555 0142", "14165550142" → "+14165550142" if it's a Canadian number, else null. */
export function canadianNumber(input: string) {
  const ten = nanpTen(input);
  return ten && CA_AREA_CODES.has(ten.slice(0, 3)) ? `+1${ten}` : null;
}

/** A US number (including Puerto Rico and the other US territories) → E.164, else null. */
export function usNumber(input: string) {
  const ten = nanpTen(input);
  if (!ten) return null;
  const area = ten.slice(0, 3);
  return CA_AREA_CODES.has(area) || NANP_OTHER.has(area) || NANP_SPECIAL.test(area) ? null : `+1${ten}`;
}

/** Where a text can go: Canada always; the US only while `us` is on (the US delivery test). */
export function smsDestination(input: string, us: boolean) {
  return canadianNumber(input) ?? (us ? usNumber(input) : null);
}

/** Admin setting sms_us_destinations: 0 off, 1 admins only (testing), 2 everyone. */
export function usAllowed(mode: number, admin: boolean) {
  return mode === 2 || (mode === 1 && admin);
}

// GSM 03.38: basic characters count 1, extension characters count 2. Anything else makes the text UCS-2.
const GSM_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM_EXT = new Set("^{}\\[~]|€\f");

/** How many SMS parts a text takes, and how many characters are left in the last part. */
export function smsParts(text: string) {
  let septets = 0;
  let gsm = true;
  for (const ch of text) {
    if (GSM_BASIC.has(ch)) septets += 1;
    else if (GSM_EXT.has(ch)) septets += 2;
    else {
      gsm = false;
      break;
    }
  }
  const units = gsm ? septets : text.length; // UCS-2 counts UTF-16 code units
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  if (units === 0) return { parts: 0, left: single, unicode: !gsm };
  const parts = units <= single ? 1 : Math.ceil(units / multi);
  const left = (parts === 1 ? single : parts * multi) - units;
  return { parts, left, unicode: !gsm };
}
