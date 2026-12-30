import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: 'Sim',
    noLabel: 'Não',
    invalidAnswer: (sim, nao) => `Responda com "${sim}" ou "${nao}"`,
  },
  select: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
  },
  checkbox: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
    helpSubmit: 'enviar',
    helpAll: 'todos',
    helpInvert: 'inverter',
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
    requiredError: 'Você deve selecionar pelo menos uma opção',
  },
  search: {
    helpNavigate: 'navegar',
    helpSelect: 'selecionar',
  },
  rawlist: {
    disabledError: 'Esta opção está desativada e não pode ser selecionada.',
  },
  editor: {
    helpLaunch: 'abrir seu editor',
    validationError: 'Você deve fornecer um valor válido',
  },
  password: {
    maskedText: '[entrada mascarada]',
    helpToggle: 'alternar visibilidade',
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
