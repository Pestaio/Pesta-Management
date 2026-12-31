// Pure, and safe in the browser: the importer uses it on the client's own computer before anything is sent.

/**
 * Never keep Social Security numbers, card or bank numbers, passwords, or door and gate codes, even when a caller says
 * them. They are taken out of every free text before it is kept.
 */
export function redact(s: string): string {
  return s
    .replace(/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/g, "(removed)")
    // A home next to a phone number ("Unit 12 415 555 0134") is not a card.
    .replace(/\b\d(?:[ -]?\d){11,18}\b/g, (m) => (/^\d{1,5} \d{3}[ -]\d{3}[ -]\d{4}$/.test(m) ? m : "(removed)"))
    .replace(/\b(gate|door|lock|lockbox|garage|alarm|entry|access|building)\s*(code|pin|combo|combination)\b[^.,;\n]*/gi, "$1 $2 (removed)")
    .replace(/\b(password|passcode|pin)\b[^.,;\n]*/gi, "$1 (removed)")
    // "The code is 4521 for the side gate", "Keypad 1234", "Lockbox 5512", "the code to the gate is #4521".
    .replace(/\b((?<!\b(?:error|fault|zip|postal|area|promo|country)\s)codes?|keypad|lock ?box(?:es)?|combo|combination)\b([^.;\n]{0,30}?)#?\d{3,}/gi, "$1$2(removed)")
    // "4521 is the gate code".
    .replace(/#?\b\d{3,}(\s+(?:is\s+)?(?:the\s+)?(?:gate|door|front|side|back|garage|alarm|entry|building|lockbox|keypad)\s+code)/gi, "(removed)$1")
    .replace(/\b(routing|account|acct)\s*(number|no\.?|#)?\s*[:#]?\s*\d[\d -]{3,}/gi, "$1 number (removed)");
}

/** A password, PIN or door, gate, alarm or lockbox code followed by its digits. A zip or area code, or the error code on
 *  a washing machine, is fine. */
const SECRET_CODE =
  /\b(password|passcode|pass code|pin|combo|combination|lock ?box|keypad|(?<!\b(?:error|fault|zip|postal|area|promo|country)\s)code)\b\W{0,12}(is\W{0,4})?[A-Za-z]*\d{3,}/i;

/** True when a text holds a Social Security number, or a long run of digits that is not a phone number: a card or bank
 *  number. A phone number (10 digits, or 11 starting with 1), a date and a zip code are fine, so a person can write
 *  "called back on 415 555 0134" or "wants 94110". */
export function looksLikeSecretNumber(text: string): boolean {
  if (/\b\d{3}[-\s.]\d{2}[-\s.]\d{4}\b/.test(text)) return true;
  if (/\b(account|acct|routing|card|ssn|social security)\b\D{0,20}\d{4,}/i.test(text)) return true;
  // A date next to an hour ("12-30-2026 4 pm"), or a home next to a phone number ("Unit 12 415 555 0134"), is not a long
  // number: dates and phone numbers are taken out before counting digits.
  const plain = text
    .replace(/\b(?:\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2})(?![-/.]?\d)/g, " date ")
    .replace(/(?<![\d-])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?![\s.-]?\d)/g, " phone ");
  for (const run of plain.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []) {
    const digits = run.replace(/\D/g, "");
    if (digits.length < 9) continue;
    if (digits.length === 10 || (digits.length === 11 && digits.startsWith("1"))) continue;
    return true;
  }
  return false;
}

/** What in a text World must never keep, or null. Every place a person types free words asks this before saving. */
export function secretIn(text: string): "number" | "code" | null {
  return looksLikeSecretNumber(text) ? "number" : SECRET_CODE.test(text) ? "code" : null;
}
