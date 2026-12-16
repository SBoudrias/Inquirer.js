// Node's built-in TextDecoder (ICU) decodes most legacy charsets, which lets
// iconv-lite (344 KB unpacked) be an optional peer dependency: files in
// standard encodings decode natively, and iconv-lite is only loaded when the
// detected encoding needs it.
//
// TextDecoder's WHATWG tables are not always identical to iconv-lite's.
// Every charset below was verified byte-for-byte against iconv-lite 0.7.3
// (with Python's codecs as the tie-breaker): the single-byte charsets differ
// only in bytes 0x80-0x9F, patched by `sbcsPatches`; UTF-8 and ISO-2022-JP
// are exact; UTF-16/UTF-32 are decoded by small hand-rolled shims because
// TextDecoder rejects lone surrogates and flags odd-length tails that
// iconv-lite tolerates.
//
// Shift_JIS, EUC-JP, EUC-KR, Big5, and GB18030 genuinely diverge from
// iconv-lite on assigned content (cp949 extended Hangul, vendor Big5 rows,
// GB18030 PUA pairs, Shift_JIS/EUC-JP control slots), so they go through
// iconv-lite when it is installed; without it they fall back to a
// best-effort TextDecoder decode. All TextDecoders are constructed lazily:
// small-ICU Node builds only support the UTF-8/UTF-16/windows-1252 subset,
// and an unsupported label must fall back to iconv-lite rather than throw.

// Flat [byte, codepoint, ...] overrides where iconv-lite disagrees with
// TextDecoder: iconv-lite decodes the ISO-8859 C1 range (0x80-0x9F) as raw
// control characters and maps undefined windows-125x slots to U+FFFD, while
// WHATWG maps some of those bytes to visible characters.
const sbcsPatches: Record<string, number[]> = {
  'iso-8859-1': [
    0x80, 0x80, 0x82, 0x82, 0x83, 0x83, 0x84, 0x84, 0x85, 0x85, 0x86, 0x86, 0x87, 0x87,
    0x88, 0x88, 0x89, 0x89, 0x8a, 0x8a, 0x8b, 0x8b, 0x8c, 0x8c, 0x8e, 0x8e, 0x91, 0x91,
    0x92, 0x92, 0x93, 0x93, 0x94, 0x94, 0x95, 0x95, 0x96, 0x96, 0x97, 0x97, 0x98, 0x98,
    0x99, 0x99, 0x9a, 0x9a, 0x9b, 0x9b, 0x9c, 0x9c, 0x9e, 0x9e, 0x9f, 0x9f,
  ],
  'iso-8859-9': [
    0x80, 0x80, 0x82, 0x82, 0x83, 0x83, 0x84, 0x84, 0x85, 0x85, 0x86, 0x86, 0x87, 0x87,
    0x88, 0x88, 0x89, 0x89, 0x8a, 0x8a, 0x8b, 0x8b, 0x8c, 0x8c, 0x91, 0x91, 0x92, 0x92,
    0x93, 0x93, 0x94, 0x94, 0x95, 0x95, 0x96, 0x96, 0x97, 0x97, 0x98, 0x98, 0x99, 0x99,
    0x9a, 0x9a, 0x9b, 0x9b, 0x9c, 0x9c, 0x9f, 0x9f,
  ],
  'windows-1250': [0x81, 0xfffd, 0x83, 0xfffd, 0x88, 0xfffd, 0x90, 0xfffd, 0x98, 0xfffd],
  'windows-1251': [0x98, 0xfffd],
  'windows-1252': [0x81, 0xfffd, 0x8d, 0xfffd, 0x8f, 0xfffd, 0x90, 0xfffd, 0x9d, 0xfffd],
  'windows-1253': [
    0x81, 0xfffd, 0x88, 0xfffd, 0x8a, 0xfffd, 0x8c, 0xfffd, 0x8d, 0xfffd, 0x8e, 0xfffd,
    0x8f, 0xfffd, 0x90, 0xfffd, 0x98, 0xfffd, 0x9a, 0xfffd, 0x9c, 0xfffd, 0x9d, 0xfffd,
    0x9e, 0xfffd, 0x9f, 0xfffd,
  ],
  'windows-1254': [
    0x81, 0xfffd, 0x8d, 0xfffd, 0x8e, 0xfffd, 0x8f, 0xfffd, 0x90, 0xfffd, 0x9d, 0xfffd,
    0x9e, 0xfffd,
  ],
  'windows-1255': [
    0x81, 0xfffd, 0x8a, 0xfffd, 0x8c, 0xfffd, 0x8d, 0xfffd, 0x8e, 0xfffd, 0x8f, 0xfffd,
    0x90, 0xfffd, 0x9a, 0xfffd, 0x9c, 0xfffd, 0x9d, 0xfffd, 0x9e, 0xfffd, 0x9f, 0xfffd,
  ],
  'windows-1257': [
    0x81, 0xfffd, 0x83, 0xfffd, 0x88, 0xfffd, 0x8a, 0xfffd, 0x8c, 0xfffd, 0x90, 0xfffd,
    0x98, 0xfffd, 0x9a, 0xfffd, 0x9c, 0xfffd, 0x9f, 0xfffd,
  ],
  'windows-1258': [
    0x81, 0xfffd, 0x8a, 0xfffd, 0x8d, 0xfffd, 0x8e, 0xfffd, 0x8f, 0xfffd, 0x90, 0xfffd,
    0x9a, 0xfffd, 0x9d, 0xfffd, 0x9e, 0xfffd,
  ],
  'windows-874': [
    0x81, 0xfffd, 0x82, 0xfffd, 0x83, 0xfffd, 0x84, 0xfffd, 0x86, 0xfffd, 0x87, 0xfffd,
    0x88, 0xfffd, 0x89, 0xfffd, 0x8a, 0xfffd, 0x8b, 0xfffd, 0x8c, 0xfffd, 0x8d, 0xfffd,
    0x8e, 0xfffd, 0x8f, 0xfffd, 0x90, 0xfffd, 0x98, 0xfffd, 0x99, 0xfffd, 0x9a, 0xfffd,
    0x9b, 0xfffd, 0x9c, 0xfffd, 0x9d, 0xfffd, 0x9e, 0xfffd, 0x9f, 0xfffd,
  ],
};

const patchMaps: Record<string, Map<number, number>> = {};
for (const [label, pairs] of Object.entries(sbcsPatches)) {
  const map = new Map<number, number>();
  for (let i = 0; i < pairs.length; i += 2) {
    map.set(pairs[i]!, pairs[i + 1]!);
  }
  patchMaps[label] = map;
}

// chardet's single-byte labels. Verified identical to iconv-lite outside the
// patched bytes (windows-1256, ISO-8859-2/5/6/7/8 and KOI8-R have no patch at
// all). Null marks labels a small-ICU build cannot decode.
const sbcsDecoderCache: Record<string, TextDecoder | null> = {};

function getSbcsDecoder(label: string): TextDecoder | null {
  if (label in sbcsDecoderCache) return sbcsDecoderCache[label]!;
  let decoder: TextDecoder | null;
  try {
    decoder = new TextDecoder(label);
  } catch {
    decoder = null; // small-ICU Node build: fall back to iconv-lite
  }
  sbcsDecoderCache[label] = decoder;
  return decoder;
}

function decodeSbcs(buffer: Buffer, label: string): string | undefined {
  const decoder = getSbcsDecoder(label);
  if (!decoder) return undefined;

  const patch = patchMaps[label];
  if (!patch) return decoder.decode(buffer);

  // Decode runs between the patched bytes; iconv-lite's values win for them.
  let out = '';
  let runStart = 0;
  for (let i = 0; i < buffer.length; i++) {
    const patched = patch.get(buffer[i]!);
    if (patched === undefined) continue;
    if (i > runStart) out += decoder.decode(buffer.subarray(runStart, i));
    out += String.fromCodePoint(patched);
    runStart = i + 1;
  }
  if (buffer.length > runStart) {
    out += decoder.decode(buffer.subarray(runStart));
  }
  return out;
}

// ASCII per iconv-lite: bytes 0x00-0x7F map to themselves (NUL included), and
// every byte above is U+FFFD. Reached when an all-ASCII buffer contains NUL
// bytes, which skips the ASCII fast path but is still detected as ASCII.
function decodeAscii(buffer: Buffer): string {
  let out = '';
  for (let i = 0; i < buffer.length; i++) {
    const byte = buffer[i]!;
    out += byte <= 0x7f ? String.fromCharCode(byte) : '\uFFFD';
  }
  return out;
}

// iconv-lite strips a matching leading BOM (but not a mismatched one), keeps
// lone surrogates as-is, and silently drops an odd trailing byte.
function decodeUtf16(buffer: Buffer, littleEndian: boolean): string {
  let start = 0;
  if (buffer.length >= 2) {
    const hasBom = littleEndian
      ? buffer[0] === 0xff && buffer[1] === 0xfe
      : buffer[0] === 0xfe && buffer[1] === 0xff;
    if (hasBom) start = 2;
  }

  const units: number[] = [];
  for (let i = start; i + 1 < buffer.length; i += 2) {
    units.push(
      littleEndian
        ? buffer[i]! | (buffer[i + 1]! << 8)
        : (buffer[i]! << 8) | buffer[i + 1]!,
    );
  }

  let out = '';
  for (let i = 0; i < units.length; i++) {
    const unit = units[i]!;
    const next = units[i + 1];
    if (
      unit >= 0xd800 &&
      unit <= 0xdbff &&
      next !== undefined &&
      next >= 0xdc00 &&
      next <= 0xdfff
    ) {
      out += String.fromCodePoint(0x10000 + ((unit - 0xd800) << 10) + (next - 0xdc00));
      i++;
    } else {
      out += String.fromCharCode(unit);
    }
  }
  return out;
}

// iconv-lite strips a matching leading BOM, keeps lone surrogate units as-is
// (mapping only values above plane 16 to U+FFFD), and maps a trailing
// partial unit to a single U+FFFD.
function decodeUtf32(buffer: Buffer, littleEndian: boolean): string {
  let start = 0;
  if (buffer.length >= 4) {
    const hasBom = littleEndian
      ? buffer[0] === 0xff &&
        buffer[1] === 0xfe &&
        buffer[2] === 0x00 &&
        buffer[3] === 0x00
      : buffer[0] === 0x00 &&
        buffer[1] === 0x00 &&
        buffer[2] === 0xfe &&
        buffer[3] === 0xff;
    if (hasBom) start = 4;
  }

  let out = '';
  for (let i = start; i + 3 < buffer.length; i += 4) {
    // >>> 0: the bitwise reads are signed 32-bit; units with the high bit
    // set must be compared as unsigned.
    const unit = littleEndian
      ? (buffer[i]! |
          (buffer[i + 1]! << 8) |
          (buffer[i + 2]! << 16) |
          (buffer[i + 3]! << 24)) >>>
        0
      : ((buffer[i]! << 24) |
          (buffer[i + 1]! << 16) |
          (buffer[i + 2]! << 8) |
          buffer[i + 3]!) >>>
        0;
    out += String.fromCodePoint(unit <= 0x10ffff ? unit : 0xfffd);
  }
  if ((buffer.length - start) % 4 > 0) out += '\uFFFD';
  return out;
}

const utf8Decoder = new TextDecoder('utf-8');

// Undefined = not tried yet, null = unavailable on a small-ICU build.
let iso2022JpDecoder: TextDecoder | null | undefined;

function getIso2022JpDecoder(): TextDecoder | null {
  iso2022JpDecoder ??= (() => {
    try {
      return new TextDecoder('ISO-2022-JP');
    } catch {
      return null;
    }
  })();
  return iso2022JpDecoder;
}

const sbcsLabels = new Set([
  'iso-8859-1',
  'iso-8859-2',
  'iso-8859-5',
  'iso-8859-6',
  'iso-8859-7',
  'iso-8859-8',
  'iso-8859-9',
  'koi8-r',
  'windows-1250',
  'windows-1251',
  'windows-1252',
  'windows-1253',
  'windows-1254',
  'windows-1255',
  'windows-1256',
  'windows-1257',
  'windows-1258',
  'windows-874',
]);

// chardet labels where iconv-lite and TextDecoder disagree on assigned
// content: cp949 extended Hangul (EUC-KR), vendor Big5 rows, GB18030 PUA
// pairs, Shift_JIS/EUC-JP control slots. With iconv-lite installed these
// decode through it.
const iconvPreferredLabels = new Set([
  'shift_jis',
  'euc-jp',
  'euc-kr',
  'big5',
  'gb18030',
]);

// Exact native decode for every chardet label TextDecoder handles identically
// to iconv-lite. Labels are matched case-insensitively (chardet returns
// mixed-case labels like 'UTF-16LE' or 'Big5'). Returns undefined when
// iconv-lite is needed: the CJK labels above, ISO-2022-KR / ISO-2022-CN
// (which neither decoder supports), or a label a small-ICU build cannot
// construct.
export function nativeDecode(buffer: Buffer, encoding: string): string | undefined {
  switch (encoding.toLowerCase()) {
    case 'utf8':
      // TextDecoder's UTF-8 matches iconv-lite exactly, including BOM
      // stripping and invalid-sequence handling.
      return utf8Decoder.decode(buffer);
    case 'ascii':
      return decodeAscii(buffer);
    case 'utf-16le':
      return decodeUtf16(buffer, true);
    case 'utf-16be':
      return decodeUtf16(buffer, false);
    case 'utf-32le':
      return decodeUtf32(buffer, true);
    case 'utf-32be':
      return decodeUtf32(buffer, false);
    case 'iso-2022-jp': {
      const decoder = getIso2022JpDecoder();
      return decoder ? decoder.decode(buffer) : undefined;
    }
  }
  const label = encoding.toLowerCase();
  if (sbcsLabels.has(label)) return decodeSbcs(buffer, label);
  return undefined;
}

export function prefersIconv(encoding: string): boolean {
  return iconvPreferredLabels.has(encoding.toLowerCase());
}

// Best-effort decode for the CJK labels when iconv-lite is not installed:
// TextDecoder gets the standard mappings right (all of KS X 1001, JIS X 0208
// and the standard Big5/GB18030 rows) and only differs from iconv-lite on
// vendor extension rows.
const bestEffortDecoders: Record<string, TextDecoder | null> = {};

export function bestEffortDecode(buffer: Buffer, encoding: string): string | undefined {
  if (!(encoding in bestEffortDecoders)) {
    try {
      bestEffortDecoders[encoding] = new TextDecoder(encoding);
    } catch {
      bestEffortDecoders[encoding] = null; // small-ICU Node build
    }
  }
  const decoder = bestEffortDecoders[encoding];
  return decoder ? decoder.decode(buffer) : undefined;
}

export function decodeUtf8(buffer: Buffer): string {
  return utf8Decoder.decode(buffer);
}
