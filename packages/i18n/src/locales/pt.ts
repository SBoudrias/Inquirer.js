import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: 'Sim',
    noLabel: 'Não',
    invalidAnswer: (sim, nao) => `A resposta deve ser "${sim}" ou "${nao}"`,
  },
  select: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
  },
  checkbox: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
    helpSubmit: 'enviar',
    helpAll: 'todos',
    helpInvert: 'inverter',
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
    requiredError: 'Pelo menos uma opção deve ser selecionada',
    validationError: 'Uma seleção válida deve ser feita',
  },
  search: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
    validationError: 'Uma opção válida deve ser selecionada',
    noResults: 'Nenhum resultado encontrado',
    searchFailed: 'A pesquisa falhou',
  },
  expand: {
    emptyError: 'Uma tecla deve ser digitada',
    invalidChoice: (tecla) => `Nenhuma opção tem a tecla "${tecla}"`,
  },
  rawlist: {
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
    emptyError: 'Uma tecla deve ser digitada',
    invalidChoice: (tecla) => `Nenhuma opção tem a tecla "${tecla}"`,
  },
  editor: {
    helpLaunch: 'abrir seu editor',
    validationError: 'Um valor válido deve ser fornecido',
  },
  password: {
    maskedText: '[entrada mascarada]',
    helpToggle: 'alternar visibilidade',
    validationError: 'Um valor válido deve ser fornecido',
  },
  input: {
    requiredError: 'Um valor deve ser fornecido',
    validationError: 'Um valor válido deve ser fornecido',
    patternError: 'O valor não corresponde ao padrão esperado',
  },
  number: {
    validationError: 'Um número válido deve ser fornecido',
    minError: (min) => `O valor deve ser no mínimo ${min}`,
    maxError: (max) => `O valor deve ser no máximo ${max}`,
    rangeError: (min, max) => `O valor deve estar entre ${min} e ${max}`,
    stepError: (step, min) =>
      `O valor deve ser um múltiplo de ${step}${min == null ? '' : ` a partir de ${min}`}`,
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
