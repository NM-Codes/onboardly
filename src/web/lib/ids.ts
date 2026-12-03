const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const CHARS = `${LETTERS}0123456789`;

/** A uniformly random character from `alphabet` (rejection sampling, so there is no modulo bias). */
function pick(alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  const byte = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(byte);
    if (byte[0]! < limit) return alphabet[byte[0]! % alphabet.length]!;
  }
}

/**
 * A new random id for onboarding content: 12 characters from [a-z0-9], the first a letter, so it matches the
 * server's id pattern. It carries no information about order or about other ids (e.g. a match pair's rightId is
 * not derived from the pair id), so nothing can be learned from it in the student view.
 */
export function newId(): string {
  let id = pick(LETTERS);
  while (id.length < 12) id += pick(CHARS);
  return id;
}
