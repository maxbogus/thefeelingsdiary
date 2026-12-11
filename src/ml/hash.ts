/**
 * sha256 текста для ключа кэша анализа (TFD-2.4, ADR-002 «Триггер инференса»).
 *
 * Кэш ключуется `sha256(text) + model + revision + dtype`: хэш ловит смену
 * текста, остальное — смену весов. `TextEncoder` кодирует UTF-8, поэтому «ё»,
 * эмодзи и любые multibyte-символы дают стабильный дайджест.
 */
export async function sha256Hex(text: string): Promise<string> {
  const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
  if (subtle === undefined) {
    throw new Error('SubtleCrypto недоступен: не могу посчитать sha256 текста');
  }
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

/** Байты дайджеста → строчный hex (64 символа для sha256). */
function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}
