import { describe, it, expect, expectTypeOf } from 'vitest';
import { screen } from '@inquirer/testing/vitest';

// Import AFTER @inquirer/testing/vitest to ensure mocks are applied
import { select } from '@inquirer/i18n/zh';

const choices = [
  { name: '选项一', value: '1' },
  { name: '选项二', value: '2' },
  { name: '选项三', value: '3' },
];

describe('select (zh)', () => {
  it('idle state shows first choice highlighted with Chinese help tip', async () => {
    const answer = select({ message: '请选择', choices });
    const output = screen.getScreen();
    expect(output).toContain('导航');
    expect(output).toContain('选择');
    expect(output).toContain('❯ 选项一');

    screen.keypress('enter');
    await answer;
  });

  it('pressing down highlights second choice', async () => {
    const answer = select({ message: '请选择', choices });
    screen.keypress('down');
    expect(screen.getScreen()).toContain('❯ 选项二');

    screen.keypress('enter');
    await answer;
  });

  it('pressing enter selects the current choice', async () => {
    const answer = select({ message: '请选择', choices });
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择 选项一"`);
  });

  it('shows the disabled choice error in Chinese', async () => {
    const answer = select({
      message: '请选择',
      choices: [...choices, { name: '选项四', value: '4', disabled: true }],
    });
    screen.keypress('down');
    screen.keypress('down');
    screen.keypress('down');
    screen.keypress('enter');
    expect(screen.getScreen()).toContain('该选项已被禁用，无法选择。');

    screen.keypress('up');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('3');
  });

  it('keeps the literal types of the choice values', async () => {
    const answer = select({ message: '请选择', choices: ['1', '2'] });
    expectTypeOf(answer).resolves.toEqualTypeOf<'1' | '2'>();

    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
  });

  it('lets the theme hide the help tip', async () => {
    const answer = select({
      message: '请选择',
      choices,
      theme: { style: { keysHelpTip: () => {} } },
    });
    expect(screen.getScreen()).toMatchInlineSnapshot(`
      "? 请选择
      ❯ 选项一
        选项二
        选项三"
    `);

    screen.keypress('enter');
    await answer;
  });

  it('passes translated labels to a custom keysHelpTip formatter', async () => {
    const answer = select({
      message: '请选择',
      choices,
      theme: {
        style: {
          keysHelpTip: (keys: Array<[string, string]>) =>
            keys.map(([key, label]) => `${key}:${label}`).join(' '),
        },
      },
    });
    // The formatter receives the Chinese labels, not the English ones.
    expect(screen.getScreen()).toMatchInlineSnapshot(`
      "? 请选择
      ❯ 选项一
        选项二
        选项三

      ↑↓:导航 ⏎:选择"
    `);

    screen.keypress('enter');
    await answer;
  });
});
