import { describe, it, expect, expectTypeOf } from 'vitest';
import { screen } from '@inquirer/testing/vitest';

// Import AFTER @inquirer/testing/vitest to ensure mocks are applied
import { rawlist } from '@inquirer/i18n/zh';

const choices = [
  { name: '选项一', value: '1' },
  { name: '选项二', value: '2' },
  { name: '选项三', value: '3' },
];

describe('rawlist (zh)', () => {
  it('idle state shows numbered choices', async () => {
    const answer = rawlist({ message: '请选择', choices });
    const output = screen.getScreen();
    expect(output).toContain('1) 选项一');
    expect(output).toContain('2) 选项二');
    expect(output).toContain('3) 选项三');

    screen.type('1');
    screen.keypress('enter');
    await answer;
  });

  it('typing a number highlights that item', async () => {
    const answer = rawlist({ message: '请选择', choices });
    screen.type('2');
    expect(screen.getScreen()).toContain('2');

    screen.keypress('enter');
    await answer;
  });

  it('keeps the literal types of the choice values', async () => {
    const answer = rawlist({ message: '请选择', choices: ['1', '2'] });
    expectTypeOf(answer).resolves.toEqualTypeOf<'1' | '2'>();

    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
  });

  it('pressing enter selects the typed choice', async () => {
    const answer = rawlist({ message: '请选择', choices });
    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择 选项一"`);
  });

  it('shows the localized error when submitting a disabled choice', async () => {
    const answer = rawlist({
      message: '请选择',
      choices: [...choices, { name: '选项四', value: '4', disabled: true }],
    });
    screen.type('4');
    screen.keypress('enter');
    expect(screen.getScreen()).toContain('该选项已被禁用，无法选择。');

    // The prompt stays usable: a valid pick goes through after the error.
    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
  });

  it('lets the theme override the localized error', async () => {
    const answer = rawlist({
      message: '请选择',
      choices: [...choices, { name: '选项四', value: '4', disabled: true }],
      theme: { i18n: { disabledError: '不行' } },
    });
    screen.type('4');
    screen.keypress('enter');
    expect(screen.getScreen()).toContain('不行');

    screen.type('1');
    screen.keypress('enter');
    await expect(answer).resolves.toBe('1');
  });
});
