import { describe, it, expect, expectTypeOf } from 'vitest';
import { screen } from '@inquirer/testing/vitest';

// Import AFTER @inquirer/testing/vitest to ensure mocks are applied
import { checkbox } from '@inquirer/i18n/zh';

const choices = [
  { name: '选项一', value: '1' },
  { name: '选项二', value: '2' },
  { name: '选项三', value: '3' },
];

describe('checkbox (zh)', () => {
  it('idle state shows choices with Chinese help tip', async () => {
    const answer = checkbox({ message: '请选择', choices });
    const output = screen.getScreen();
    expect(output).toContain('导航');
    expect(output).toContain('选择');
    expect(output).toContain('提交');
    expect(output).toContain('全选');
    expect(output).toContain('反选');

    screen.keypress({ name: 'space' });
    screen.keypress('enter');
    await answer;
  });

  it('pressing space selects the first item', async () => {
    const answer = checkbox({ message: '请选择', choices });
    screen.keypress({ name: 'space' });
    expect(screen.getScreen()).toContain('◉');

    screen.keypress('enter');
    await answer;
  });

  it('shows the disabled choice error in Chinese', async () => {
    const answer = checkbox({
      message: '请选择',
      choices: [...choices, { name: '选项四', value: '4', disabled: true }],
    });
    screen.keypress('4');
    expect(screen.getScreen()).toContain('该选项已被禁用，无法选择。');

    screen.keypress('1');
    expect(screen.getScreen()).not.toContain('该选项已被禁用');

    screen.keypress('enter');
    await answer;
  });

  it('shows the required error in Chinese', async () => {
    const answer = checkbox({ message: '请选择', choices, required: true });
    screen.keypress('enter');
    expect(screen.getScreen()).toContain('必须至少选择一个选项');

    screen.keypress({ name: 'space' });
    expect(screen.getScreen()).not.toContain('必须至少选择一个选项');

    screen.keypress('enter');
    await expect(answer).resolves.toEqual(['1']);
  });

  it('keeps the literal types of the choice values', async () => {
    const answer = checkbox({ message: '请选择', choices: ['1', '2'] });
    expectTypeOf(answer).resolves.toEqualTypeOf<Array<'1' | '2'>>();

    screen.keypress({ name: 'space' });
    screen.keypress('enter');
    await expect(answer).resolves.toEqual(['1']);
  });

  it('pressing enter submits selected values', async () => {
    const answer = checkbox({ message: '请选择', choices });
    screen.keypress({ name: 'space' });
    screen.keypress('enter');
    await expect(answer).resolves.toEqual(['1']);
    expect(screen.getScreen()).toMatchInlineSnapshot(`"✔ 请选择 选项一"`);
  });
});
