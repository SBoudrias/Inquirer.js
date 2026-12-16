// Node's built-in TextDecoder (ICU) decodes most legacy charsets, which lets
// iconv-lite (344 KB unpacked) be an optional peer dependency: files in
// standard encodings decode natively, and iconv-lite is only loaded when the
// detected encoding needs it.
//
// What ICU-based decoding cannot do is stay byte-stable across Node versions:
// its tables change with ICU releases, so single-byte charsets decode through
// tables embedded below (extracted from iconv-lite, verified against Python's
// codecs) instead of TextDecoder. UTF-8 and ISO-2022-JP are spec'd by the
// WHATWG Encoding Standard and stable, so they use TextDecoder directly.
// UTF-16/UTF-32 are decoded by small hand-rolled shims because TextDecoder
// rejects lone surrogates and flags odd-length tails that iconv-lite tolerates.
//
// Shift_JIS, EUC-JP, EUC-KR, Big5, and GB18030 genuinely diverge from
// iconv-lite on assigned content (cp949 extended Hangul, vendor Big5 rows,
// GB18030 PUA pairs, Shift_JIS/EUC-JP control slots), so they go through
// iconv-lite when it is installed; without it they fall back to a best-effort
// TextDecoder decode.

// Byte 0x80-0xFF mappings per charset (index 0 is byte 0x80), extracted from
// iconv-lite 0.7.3. Bytes below 0x80 are ASCII in all of them. Unmapped
// slots hold U+FFFD, matching iconv-lite.
const sbcsTables: Record<string, string> = {
  'iso-8859-1':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ',
  'iso-8859-2':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f Ą˘Ł¤ĽŚ§¨ŠŞŤŹ­ŽŻ°ą˛ł´ľśˇ¸šşťź˝žżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙',
  'iso-8859-5':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f ЁЂЃЄЅІЇЈЉЊЋЌ­ЎЏАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя№ёђѓєѕіїјљњћќ§ўџ',
  'iso-8859-6':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f ���¤�������،­�������������؛���؟�ءآأؤإئابةتثجحخدذرزسشصضطظعغ�����ـفقكلمنهوىيًٌٍَُِّْ�������������',
  'iso-8859-7':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f ‘’£€₯¦§¨©ͺ«¬­�―°±²³΄΅Ά·ΈΉΊ»Ό½ΎΏΐΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡ�ΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψωϊϋόύώ�',
  'iso-8859-8':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f �¢£¤¥¦§¨©×«¬­®¯°±²³´µ¶·¸¹÷»¼½¾��������������������������������‗אבגדהוזחטיךכלםמןנסעףפץצקרשת��‎‏�',
  'iso-8859-9':
    '\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏĞÑÒÓÔÕÖ×ØÙÚÛÜİŞßàáâãäåæçèéêëìíîïğñòóôõö÷øùúûüışÿ',
  'koi8-r':
    '─│┌┐└┘├┤┬┴┼▀▄█▌▐░▒▓⌠■∙√≈≤≥ ⌡°²·÷═║╒ё╓╔╕╖╗╘╙╚╛╜╝╞╟╠╡Ё╢╣╤╥╦╧╨╩╪╫╬©юабцдефгхийклмнопярстужвьызшэщчъЮАБЦДЕФГХИЙКЛМНОПЯРСТУЖВЬЫЗШЭЩЧЪ',
  'windows-1250':
    '€�‚�„…†‡�‰Š‹ŚŤŽŹ�‘’“”•–—�™š›śťžź ˇ˘Ł¤Ą¦§¨©Ş«¬­®Ż°±˛ł´µ¶·¸ąş»Ľ˝ľżŔÁÂĂÄĹĆÇČÉĘËĚÍÎĎĐŃŇÓÔŐÖ×ŘŮÚŰÜÝŢßŕáâăäĺćçčéęëěíîďđńňóôőö÷řůúűüýţ˙',
  'windows-1251':
    'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—�™љ›њќћџ ЎўЈ¤Ґ¦§Ё©Є«¬­®Ї°±Ііґµ¶·ё№є»јЅѕїАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя',
  'windows-1252':
    '€�‚ƒ„…†‡ˆ‰Š‹Œ�Ž��‘’“”•–—˜™š›œ�žŸ ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ',
  'windows-1253':
    '€�‚ƒ„…†‡�‰�‹�����‘’“”•–—�™�›���� ΅Ά£¤¥¦§¨©�«¬­®―°±²³΄µ¶·ΈΉΊ»Ό½ΎΏΐΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡ�ΣΤΥΦΧΨΩΪΫάέήίΰαβγδεζηθικλμνξοπρςστυφχψωϊϋόύώ�',
  'windows-1254':
    '€�‚ƒ„…†‡ˆ‰Š‹Œ����‘’“”•–—˜™š›œ��Ÿ ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏĞÑÒÓÔÕÖ×ØÙÚÛÜİŞßàáâãäåæçèéêëìíîïğñòóôõö÷øùúûüışÿ',
  'windows-1255':
    '€�‚ƒ„…†‡ˆ‰�‹�����‘’“”•–—˜™�›���� ¡¢£₪¥¦§¨©×«¬­®¯°±²³´µ¶·¸¹÷»¼½¾¿ְֱֲֳִֵֶַָֹֺֻּֽ־ֿ׀ׁׂ׃װױײ׳״�������אבגדהוזחטיךכלםמןנסעףפץצקרשת��‎‏�',
  'windows-1256':
    '€پ‚ƒ„…†‡ˆ‰ٹ‹Œچژڈگ‘’“”•–—ک™ڑ›œ‌‍ں ،¢£¤¥¦§¨©ھ«¬­®¯°±²³´µ¶·¸¹؛»¼½¾؟ہءآأؤإئابةتثجحخدذرزسشصض×طظعغـفقكàلâمنهوçèéêëىيîïًٌٍَôُِ÷ّùْûü‎‏ے',
  'windows-1257':
    '€�‚�„…†‡�‰�‹�¨ˇ¸�‘’“”•–—�™�›�¯˛� �¢£¤�¦§Ø©Ŗ«¬­®Æ°±²³´µ¶·ø¹ŗ»¼½¾æĄĮĀĆÄÅĘĒČÉŹĖĢĶĪĻŠŃŅÓŌÕÖ×ŲŁŚŪÜŻŽßąįāćäåęēčéźėģķīļšńņóōõö÷ųłśūüżž˙',
  'windows-1258':
    '€�‚ƒ„…†‡ˆ‰�‹Œ����‘’“”•–—˜™�›œ��Ÿ ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂĂÄÅÆÇÈÉÊË̀ÍÎÏĐÑ̉ÓÔƠÖ×ØÙÚÛÜỮßàáâăäåæçèéêë́íîïđṇ̃óôơö÷øùúûüư₫ÿ',
  'windows-874':
    '€����…�����������‘’“”•–—�������� กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรฤลฦวศษสหฬอฮฯะัาำิีึืฺุู����฿เแโใไๅๆ็่้๊๋์ํ๎๏๐๑๒๓๔๕๖๗๘๙๚๛����',
};

const sbcsLabels = new Set(Object.keys(sbcsTables));

function decodeSbcs(buffer: Buffer, label: string): string | undefined {
  const table = sbcsTables[label];
  if (table === undefined) return undefined;

  const chars: string[] = [];
  for (let i = 0; i < buffer.length; i++) {
    const byte = buffer[i]!;
    chars.push(byte < 0x80 ? String.fromCharCode(byte) : table[byte - 0x80]!);
  }
  return chars.join('');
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

// Exact native decode for every chardet label that decodes identically to
// iconv-lite without ICU tables. Labels are matched case-insensitively
// (chardet returns mixed-case labels like 'UTF-16LE' or 'Big5'). Returns
// undefined when iconv-lite is needed: the CJK labels above, ISO-2022-KR /
// ISO-2022-CN (which neither decoder supports), or anything unknown.
export function nativeDecode(buffer: Buffer, encoding: string): string | undefined {
  switch (encoding.toLowerCase()) {
    case 'utf8':
      // WHATWG's UTF-8 matches iconv-lite exactly, including BOM stripping
      // and invalid-sequence handling, and is stable across Node versions.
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
