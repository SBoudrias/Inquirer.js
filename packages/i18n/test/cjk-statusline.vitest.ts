import { screen } from '@inquirer/testing/vitest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cursorTo } from '@inquirer/ansi';
import { stripVTControlCharacters } from 'node:util';
import stringWidth from 'fast-string-width';

// Import AFTER @inquirer/testing/vitest to ensure mocks are applied
import { confirm, input, select, rawlist, password, editor } from '@inquirer/i18n/zh';

// The default statusLine joins its parts with a single ASCII space:
// [prefix, message, defaultValue, answer] filtered on undefined, then
// trimEnd(). These suites pin that join through the localized zh prompts,
// where every part is wide (CJK) — the case where a broken separator would
// show as mojibake or a double space.
describe('statusLine join with CJK next to ASCII parts (zh)', () => {
  it('confirm renders the CJK default next to the question, and the CJK answer when done', async () => {
    const answer = confirm({ message: '请选择一个国家' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 请选择一个国家 (是/否)"`);

    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择一个国家 是"`);
  });

  it('input renders a CJK defaultValue in parentheses next to a CJK message', async () => {
    const answer = input({ message: '你的名字', default: '张三' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 你的名字 (张三)"`);

    screen.type('李四');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 你的名字 李四"`);

    screen.keypress('enter');
    await expect(answer).resolves.toBe('李四');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 你的名字 李四"`);
  });

  it('input joins a mixed-script message, default and answer with single spaces', async () => {
    const answer = input({ message: '输入 port 名称', default: '端口A' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 输入 port 名称 (端口A)"`);

    screen.type('端口B');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 输入 port 名称 端口B"`);

    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 输入 port 名称 端口B"`);
  });

  it('select renders CJK choices and the localized help legend', async () => {
    const answer = select({
      message: '请选择一个国家',
      choices: [
        { name: '中国', value: 'cn' },
        { name: '日本', value: 'jp' },
      ],
    });
    const idle = screen.getScreen();
    expect(idle).toContain('❯ 中国');
    expect(idle).toContain('日本');
    expect(idle).toContain('导航');
    expect(idle).toContain('选择');

    screen.keypress('enter');
    await expect(answer).resolves.toBe('cn');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择一个国家 中国"`);
  });

  it('rawlist renders numbered CJK choices, and the choice name once done', async () => {
    const answer = rawlist({
      message: '请选择',
      choices: [
        { name: '选项一', value: '1' },
        { name: '选项二', value: '2' },
      ],
    });
    const idle = screen.getScreen();
    expect(idle).toContain('1) 选项一');
    expect(idle).toContain('2) 选项二');

    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择 选项一"`);
  });

  it('password shows the CJK masked placeholder and toggle legend', async () => {
    const answer = password({ message: '密码' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`
      "? 密码 [输入已隐藏]
      ctrl+t 切换可见性"
    `);

    screen.type('秘密');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('秘密');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 密码"`);
  });

  it('editor renders the second-line launch legend and completes round-trip', async () => {
    const answer = editor({ message: '请输入描述' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`
      "? 请输入描述
      ⏎ 启动编辑器"
    `);

    screen.keypress('enter');
    screen.type('内容');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('内容');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请输入描述"`);
  });

  it('keeps the cursor slot after the message on the idle input line', async () => {
    // An idle input with no default and no answer keeps the separator space
    // before the empty answer part, so the cursor sits in that slot instead
    // of against the message. The screen strips trailing whitespace, so
    // assert on the raw render's cursor position instead — same pin as
    // `password.vitest.ts` (#2360).
    const answer = input({ message: '内容' });
    const raw = screen.getScreen({ raw: true });
    const promptLine = stripVTControlCharacters(raw).split('\n')[0] ?? '';
    expect(promptLine).toBe('? 内容');
    // The cursor sits one column past the message: 2 ASCII + 2 wide chars ×2,
    // plus the separator slot the empty answer leaves.
    expect(raw.endsWith(cursorTo(stringWidth(promptLine) + 1))).toBe(true);

    screen.type('答案');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('答案');
  });

  it('rawlist shows the localized disabled error and stays usable', async () => {
    const answer = rawlist({
      message: '请选择',
      choices: [
        { name: '选项一', value: '1' },
        { name: '选项二', value: '2', disabled: true },
      ],
    });
    screen.type('2');
    screen.keypress('enter');
    expect(screen.getScreen()).toContain('该选项已被禁用，无法选择。');

    // The prompt stays usable: a valid pick goes through after the error.
    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
  });
});

describe('auto locale detection drives the CJK statusLine end-to-end', () => {
  beforeEach(() => {
    for (const key of ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES', 'LANG']) {
      vi.stubEnv(key, undefined);
    }
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('LANG=zh_CN.UTF-8 renders the Chinese statusLine without an explicit locale', async () => {
    vi.stubEnv('LANG', 'zh_CN.UTF-8');
    const { confirm: autoConfirm } = await import('../src/index.ts');

    const answer = autoConfirm({ message: '继续?' });
    expect(screen.getScreen()).toMatchInlineSnapshot(`"? 继续? (是/否)"`);

    screen.keypress('enter');
    await answer;
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 继续? 是"`);
  });
});
