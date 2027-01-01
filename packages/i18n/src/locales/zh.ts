import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: '是',
    noLabel: '否',
    invalidAnswer: (yes, no) => `回答必须是“${yes}”或“${no}”`,
  },
  select: {
    helpNavigate: '导航',
    helpSelect: '选择',
    disabledError: '该选项已被禁用，无法选择。',
  },
  checkbox: {
    helpNavigate: '导航',
    helpSelect: '选择',
    helpSubmit: '提交',
    helpAll: '全选',
    helpInvert: '反选',
    disabledError: '该选项已被禁用，无法选择。',
    requiredError: '必须至少选择一个选项',
    validationError: '必须做出有效的选择',
  },
  search: {
    helpNavigate: '导航',
    helpSelect: '选择',
    disabledError: '该选项已被禁用，无法选择。',
    validationError: '必须选择一个有效的选项',
    noResults: '未找到结果',
    searchFailed: '搜索失败',
  },
  expand: {
    emptyError: '必须输入一个按键',
    invalidChoice: (key) => `没有按键为“${key}”的选项`,
  },
  rawlist: {
    disabledError: '该选项已被禁用，无法选择。',
    emptyError: '必须输入一个按键',
    invalidChoice: (key) => `没有按键为“${key}”的选项`,
  },
  editor: {
    helpLaunch: '启动编辑器',
    validationError: '必须提供有效的值',
  },
  password: {
    maskedText: '[输入已隐藏]',
    helpToggle: '切换可见性',
    validationError: '必须提供有效的值',
  },
  input: {
    requiredError: '必须提供一个值',
    validationError: '必须提供有效的值',
    patternError: '该值与预期的格式不匹配',
  },
  number: {
    validationError: '必须提供有效的数字',
    minError: (min) => `值必须大于或等于 ${min}`,
    maxError: (max) => `值必须小于或等于 ${max}`,
    rangeError: (min, max) => `值必须介于 ${min} 和 ${max} 之间`,
    stepError: (step, min) =>
      min == null ? `值必须是 ${step} 的倍数` : `值必须是从 ${min} 起算的 ${step} 的倍数`,
  },
};

export const {
  confirm,
  select,
  checkbox,
  search,
  expand,
  rawlist,
  editor,
  input,
  number,
  password,
} = createLocalizedPrompts(locale);

export { Separator } from '@inquirer/prompts';
