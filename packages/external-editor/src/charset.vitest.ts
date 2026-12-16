import { describe, expect, it } from 'vitest';
import chardet from 'chardet';
import iconv from 'iconv-lite';
import { bestEffortDecode, nativeDecode, prefersIconv } from './charset.ts';

// The charset matrix: every chardet label that TextDecoder handles must decode
// byte-identically to iconv-lite (which stays the reference codec), while the
// CJK labels that genuinely diverge must be flagged as iconv-preferred.
// Divergence hot spots (verified when this was written, against
// iconv-lite 0.7.3 and Python's codecs as tie-breaker):
// - EUC-KR: WHATWG covers only the KS X 1001 subset of cp949, so compound
//   Hangul like 앉/없 is unmapped (~8.9k pairs).
// - Big5: 260 vendor-row pairs disagree (e.g. 0xC6A1: iconv → ①, WHATWG → PUA).
// - GB18030: 18 PUA pairs disagree (e.g. 0xA6D9).
// - Shift_JIS / EUC-JP: control-slot bytes 0x1A/0x1C/0x7F are shuffled.

describe('single-byte charsets decode identically to iconv-lite', () => {
  const sbcsLabels = [
    'ISO-8859-1',
    'ISO-8859-2',
    'ISO-8859-5',
    'ISO-8859-6',
    'ISO-8859-7',
    'ISO-8859-8',
    'ISO-8859-9',
    'KOI8-R',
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
  ];

  // Every byte 0x00-0xFF must decode identically, including the C1 range
  // where iconv-lite and WHATWG disagree (patched in charset.ts).
  it.each(sbcsLabels)('%s: all 256 bytes match iconv-lite', (label) => {
    const buffer = Buffer.alloc(256);
    for (let b = 0; b < 256; b++) buffer[b] = b;
    expect(nativeDecode(buffer, label)).toBe(iconv.decode(buffer, label));
  });

  it.each(sbcsLabels)('%s: real text round-trips', (label) => {
    const text = {
      'ISO-8859-1': 'Les naïfs åmgûm blößen «ça va très bien» ÿé è à ç ø å æ ©®°±·',
      'ISO-8859-2': 'Příliš žluťoučký kůň úpěl ďábelské ódy ľščťžýáíé',
      'ISO-8859-5': 'Съешь же ещё этих мягких французских булок да выпей чаю',
      'ISO-8859-6': 'النص العربي للاختبار هذه جملة عربية طويلة',
      'ISO-8859-7': 'Γιατί δεν μπορώ ελληνική γλώσσα δοκιμαστικό κείμενο',
      'ISO-8859-8': 'זהו טקסט בדיקה בעברית מכיל מילים רבות בעברית',
      'ISO-8859-9': 'Pijamalı hasta yağız şoföre çabucak güvendi ğüşıöç ĞÜŞİÖÇ',
      'KOI8-R': 'Съешь же ещё этих мягких французских булок да выпей чаю',
      'windows-1250': '„Příliš žluťoučký kůň“ … ľščťžýáíé Staré slovanské písmo',
      'windows-1251': 'Съешь же ещё этих мягких французских булок да выпей чаю',
      'windows-1252': 'Testing — ’ quotes ’ naïve café … €',
      'windows-1253': 'Το κείμενο με “ειδικά” σύμβολα … € – — ελληνικές λέξεις',
      'windows-1254': 'Türkçe “tırnak” … € – — İ ı Ş ş Ğ ğ Ü ü Ö ö Ç ç',
      'windows-1255': 'טקסט בעברית עם “מרכאות” … € – — ק מ ש ל ת ור ב ה מ י ם',
      'windows-1256': 'النص العربي للاختبار، هذه جملة عربية طويلة تحتوي على حروف',
      'windows-1257': 'āēīōū ŖŗŲų ĖėĮįĻļŅņŚśŻż — €',
      'windows-1258': 'à á â è é ê í ó ù ú ă Đ đ ơ ư — €',
      'windows-874': 'ไทย ข้อความ สำหรับ ทดสอบ การเข้ารหัส',
    }[label];
    if (!text) throw new Error(`missing sample for ${label}`);

    const buffer = iconv.encode(text, label);
    expect(nativeDecode(buffer, label)).toBe(text);
    expect(nativeDecode(buffer, label)).toBe(iconv.decode(buffer, label));
  });

  it('chardet labels match the sampled buffers', () => {
    // Detection drives which label reaches the decoder; pin the samples so a
    // chardet behavior change cannot silently re-route the matrix.
    const samples: Record<string, string> = {
      'ISO-8859-1':
        'Les naïfs åmgûm blößen treviga snön förräntar mathématiciens à Paris; ça va très bien, ÿé è à ç ø å æ.',
      'ISO-8859-2':
        'Příliš žluťoučký kůň úpěl ďábelské ódy. Ľščťžýáíé staré slovanské písmo sa používa v strednej Európe.',
      'ISO-8859-5': 'кириллица текст проверка',
      'ISO-8859-6':
        'النص العربي للاختبار، هذه جملة عربية طويلة تحتوي على حروف عربية مختلفة للتحقق من الترميز الصحيح.',
      'ISO-8859-7':
        'Γιατί δεν μπορώ ελληνική γλώσσα; Αυτό είναι ένα δοκιμαστικό κείμενο στα ελληνικά με πολλές λέξεις.',
      'ISO-8859-8':
        'זהו טקסט בדיקה בעברית. הטקסט הזה מכיל מילים רבות בעברית על מנת לבדוק את הקידוד של הקובץ.',
      'ISO-8859-9':
        'Pijamalı hasta yağız şoföre çabucak güvendi. Türkçe metin örnekleri ğüşıöç ĞÜŞİÖÇ ile test edilir.',
      'KOI8-R': 'кириллица текст проверка',
      'windows-1250':
        'Příliš žluťoučký kůň úpěl ďábelské ódy. Staré slovanské písmo ľščťžýáíé v strednej Európe.',
      'windows-1251': 'кириллица текст проверка',
      'windows-1252': 'Testing — ’ quotes ’ naïve café',
      'windows-1253': 'Το κείμενο με “ειδικά” σύμβολα € – — και πολλές ελληνικές λέξεις',
      'windows-1254': 'Türkçe “tırnak” € – — İ ı Ş ş ve daha birçok kelime ile uzatılmış',
      'windows-1255': 'טקסט בעברית עם “מרכאות” € – — װ ױ ײ ׳ ״ ומילים רבות בעברית',
      'windows-1256':
        'النص العربي للاختبار، هذه جملة عربية طويلة تحتوي على حروف عربية مختلفة للتحقق من الترميز.',
      'windows-1257':
        'Lietuviškas tekstas: ā ē ī ō ū Ŗ ŗ Ų ų Ė ė Į į — ir dar daugiau žodžių čia testavimui',
      'windows-1258': 'tiếng Việt văn bản',
      'windows-874': 'ไทย ข้อความ ไทย',
    };
    for (const [label, text] of Object.entries(samples)) {
      expect(chardet.detect(iconv.encode(text, label))).toBe(label);
    }
  });
});

describe('UTF-8 decodes identically to iconv-lite', () => {
  it('BOM is stripped', () => {
    const buffer = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('héllo ✓', 'utf8'),
    ]);
    expect(nativeDecode(buffer, 'utf8')).toBe('héllo ✓');
    expect(nativeDecode(buffer, 'utf8')).toBe(iconv.decode(buffer, 'utf8'));
  });

  it('invalid sequences become U+FFFD like iconv-lite', () => {
    const buffers = [
      Buffer.concat([Buffer.from('hello'), Buffer.from([0xf0, 0x9f, 0x98])]), // truncated
      Buffer.from([0xc0, 0xaf]), // overlong
      Buffer.from([0x80, 0x80]), // stray continuation
      Buffer.from([0xed, 0xa0, 0x80]), // surrogate bytes
    ];
    for (const buffer of buffers) {
      expect(nativeDecode(buffer, 'utf8')).toBe(iconv.decode(buffer, 'utf8'));
    }
  });

  it('astral content round-trips', () => {
    const buffer = Buffer.from('😀🚀 ok', 'utf8');
    expect(nativeDecode(buffer, 'utf8')).toBe('😀🚀 ok');
  });
});

describe('UTF-16 shim matches iconv-lite', () => {
  const cases: [string, Buffer][] = [
    ['plain LE', iconv.encode('UTF-16 héllo ✓ ÿ😀', 'utf16le')],
    ['plain BE', iconv.encode('UTF-16 héllo ✓ ÿ😀', 'utf16be')],
    [
      'LE with BOM',
      Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode('AB😀', 'utf16le')]),
    ],
    [
      'BE with BOM',
      Buffer.concat([Buffer.from([0xfe, 0xff]), iconv.encode('AB😀', 'utf16be')]),
    ],
    ['lone high surrogate LE', Buffer.from([0x00, 0xd8])],
    ['lone low surrogate BE', Buffer.from([0xdc, 0x00])],
    ['high surrogate then plain char', Buffer.from([0x00, 0xd8, 0x41, 0x00])],
    [
      'odd trailing byte',
      Buffer.concat([iconv.encode('AB', 'utf16le'), Buffer.from([0x41])]),
    ],
    [
      'mid-stream BOM is kept',
      Buffer.concat([
        iconv.encode('ab', 'utf16le'),
        Buffer.from([0xff, 0xfe]),
        iconv.encode('cd', 'utf16le'),
      ]),
    ],
  ];

  it.each(cases)('%s', (_name, buffer) => {
    expect(nativeDecode(buffer, 'UTF-16LE')).toBe(iconv.decode(buffer, 'UTF-16LE'));
    expect(nativeDecode(buffer, 'UTF-16BE')).toBe(iconv.decode(buffer, 'UTF-16BE'));
  });

  it('re-buffers BE content with the BE label', () => {
    const be = iconv.encode('héllo ✓ 😀', 'utf16be');
    expect(nativeDecode(be, 'UTF-16BE')).toBe('héllo ✓ 😀');
  });
});

describe('UTF-32 shim matches iconv-lite', () => {
  const cases: [string, Buffer][] = [
    ['plain LE', iconv.encode('UTF-32 héllo ✓ ÿ😀', 'utf32le')],
    ['plain BE', iconv.encode('UTF-32 héllo ✓ ÿ😀', 'utf32be')],
    [
      'LE with BOM',
      Buffer.concat([
        Buffer.from([0xff, 0xfe, 0x00, 0x00]),
        iconv.encode('AB😀', 'utf32le'),
      ]),
    ],
    [
      'BE with BOM',
      Buffer.concat([
        Buffer.from([0x00, 0x00, 0xfe, 0xff]),
        iconv.encode('AB😀', 'utf32be'),
      ]),
    ],
    ['lone BOM', Buffer.from([0xff, 0xfe, 0x00, 0x00])],
    ['surrogate unit kept (iconv keeps it)', Buffer.from([0x00, 0x00, 0xd8, 0x00])],
    ['above plane 16 → U+FFFD', Buffer.from([0xff, 0xff, 0xff, 0x7f])],
    ['noncharacter kept (iconv keeps them)', Buffer.from([0x00, 0x00, 0xfd, 0xd0])],
    [
      '1 trailing byte → one U+FFFD',
      Buffer.concat([iconv.encode('A', 'utf32le'), Buffer.from([0x41])]),
    ],
    [
      '3 trailing bytes → one U+FFFD',
      Buffer.concat([iconv.encode('A', 'utf32le'), Buffer.from([0x41, 0x41, 0x41])]),
    ],
    ['empty buffer', Buffer.alloc(0)],
  ];

  it.each(cases)('%s', (_name, buffer) => {
    expect(nativeDecode(buffer, 'UTF-32LE')).toBe(iconv.decode(buffer, 'UTF-32LE'));
    expect(nativeDecode(buffer, 'UTF-32BE')).toBe(iconv.decode(buffer, 'UTF-32BE'));
  });

  it('chardet detects UTF-32 buffers', () => {
    expect(chardet.detect(iconv.encode('UTF-32 ✓ π naïve', 'utf32le'))).toBe('UTF-32LE');
    expect(chardet.detect(iconv.encode('UTF-32 ✓ π naïve', 'utf32be'))).toBe('UTF-32BE');
  });
});

describe('ISO-2022-JP decodes natively (iconv-lite cannot)', () => {
  // Encoded with Python's iso2022_jp codec; iconv-lite has no ISO-2022-JP
  // support at all (encodingExists() is false), so before this module it
  // fell back to UTF-8 mojibake.
  const iso2022Jp = Buffer.from(
    '1b244224332473244b2441244f4024332621232433246c244f2546253925482447243921231b2842',
    'hex',
  );
  const text = 'こんにちは世界。これはテストです。';

  it('decodes the escape-sequence content', () => {
    expect(nativeDecode(iso2022Jp, 'ISO-2022-JP')).toBe(text);
  });

  it('chardet detects it', () => {
    expect(chardet.detect(iso2022Jp)).toBe('ISO-2022-JP');
  });

  it('iconv-lite indeed lacks it', () => {
    expect(iconv.encodingExists('ISO-2022-JP')).toBe(false);
  });
});

describe('ASCII matches iconv-lite', () => {
  it('bytes above 0x7F become U+FFFD', () => {
    const buffer = Buffer.concat([Buffer.from('hello'), Buffer.from([0x80, 0xfe, 0xff])]);
    expect(nativeDecode(buffer, 'ascii')).toBe(iconv.decode(buffer, 'ascii'));
  });

  it('NUL bytes pass through', () => {
    const buffer = Buffer.from([0x41, 0x00, 0x42]);
    expect(nativeDecode(buffer, 'ascii')).toBe(iconv.decode(buffer, 'ascii'));
  });
});

describe('CJK labels prefer iconv-lite (verified divergences)', () => {
  it.each(['Shift_JIS', 'EUC-JP', 'EUC-KR', 'Big5', 'GB18030'])(
    '%s is flagged',
    (label) => {
      expect(prefersIconv(label)).toBe(true);
    },
  );

  it('the divergence is real: EUC-KR cp949 extended Hangul', () => {
    // 앉 (U+C549) needs a cp949 extension pair that WHATWG leaves unmapped.
    const buffer = iconv.encode('앉다', 'euc-kr');
    expect(nativeDecode(buffer, 'EUC-KR')).toBeUndefined();
  });

  it('the divergence is real: Big5 vendor rows', () => {
    // 0xC6A1: iconv-lite → ① (U+2460), WHATWG → a PUA glyph.
    const buffer = Buffer.from([0xc6, 0xa1]);
    expect(iconv.decode(buffer, 'Big5')).toBe('①');
    expect(new TextDecoder('Big5').decode(buffer)).not.toBe('①');
  });

  it('the divergence is real: GB18030 PUA pairs', () => {
    const buffer = Buffer.from([0xa6, 0xd9]);
    expect(iconv.decode(buffer, 'GB18030')).toBe(String.fromCodePoint(0xe78d));
    expect(new TextDecoder('GB18030').decode(buffer)).not.toBe(
      String.fromCodePoint(0xe78d),
    );
  });

  it('best-effort decode still handles standard content', () => {
    // Within KS X 1001 / JIS X 0208 / standard Big5 and GB18030 rows,
    // TextDecoder decodes correctly when iconv-lite is absent.
    const korean = iconv.encode('한국어 텍스트 파일입니다', 'euc-kr');
    expect(bestEffortDecode(korean, 'EUC-KR')).toBe('한국어 텍스트 파일입니다');

    const japanese = iconv.encode('ほげ文字テスト 丂氺　能', 'EUC-JP');
    expect(bestEffortDecode(japanese, 'EUC-JP')).toBe('ほげ文字テスト 丂氺　能');

    const chinese = iconv.encode('中文測試你好', 'Big5');
    expect(bestEffortDecode(chinese, 'Big5')).toBe('中文測試你好');

    const gb = iconv.encode('中文测试你好 ①②③④⑤', 'GB18030');
    expect(bestEffortDecode(gb, 'GB18030')).toBe('中文测试你好 ①②③④⑤');

    const sjis = iconv.encode('テスト ほげ文字 能脊胼', 'Shift_JIS');
    expect(bestEffortDecode(sjis, 'Shift_JIS')).toBe('テスト ほげ文字 能脊胼');
  });

  it('standard CJK content round-trips when iconv-lite is present', () => {
    const buffer = iconv.encode('앉다 없다 값 삶', 'euc-kr');
    expect(iconv.decode(buffer, 'euc-kr')).toBe('앉다 없다 값 삶');
  });
});
