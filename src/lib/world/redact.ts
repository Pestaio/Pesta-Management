// Pure, and safe in the browser: the importer uses it on the client's own computer before anything is sent.

/**
 * Never keep Social Security numbers, card or bank numbers, passwords, or door and gate codes, even when a caller says
 * them. They are taken out of every free text before it is kept.
 */
export function redact(s: string): string {
  return s
    .replace(/\b\d{3}[- ]?\d{2}[- ]?\d{4}\b/g, "(removed)")
    .replace(/\b(?:\d[ -]?){12,19}\b/g, "(removed)")
    .replace(/\b(gate|door|lock|lockbox|garage|alarm|entry|access|building)\s*(code|pin|combo|combination)\b[^.,;\n]*/gi, "$1 $2 (removed)")
    .replace(/\b(password|passcode|pin)\b[^.,;\n]*/gi, "$1 (removed)")
    // "The code is 4521 for the side gate", "Keypad 1234", "Lockbox 5512", "the code to the gate is #4521".
    .replace(/\b(codes?|keypad|lock ?box(?:es)?|combo|combination)\b([^.;\n]{0,30}?)#?\d{3,}/gi, "$1$2(removed)")
    // "4521 is the gate code".
    .replace(/#?\b\d{3,}(\s+(?:is\s+)?(?:the\s+)?(?:gate|door|front|side|back|garage|alarm|entry|building|lockbox|keypad)\s+code)/gi, "(removed)$1")
    .replace(/\b(routing|account|acct)\s*(number|no\.?|#)?\s*[:#]?\s*\d[\d -]{3,}/gi, "$1 number (removed)");
}
