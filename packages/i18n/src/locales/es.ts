import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: 'Sí',
    noLabel: 'No',
    invalidAnswer: (si, no) => `La respuesta debe ser "${si}" o "${no}"`,
  },
  select: {
    helpNavigate: 'navegar',
    helpSelect: 'seleccionar',
  },
  checkbox: {
    helpNavigate: 'navegar',
    helpSelect: 'seleccionar',
    helpSubmit: 'enviar',
    helpAll: 'todos',
    helpInvert: 'invertir',
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
    requiredError: 'Se debe seleccionar al menos una opción',
  },
  search: {
    helpNavigate: 'navegar',
    helpSelect: 'seleccionar',
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
  },
  rawlist: {
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
  },
  editor: {
    helpLaunch: 'abrir el editor',
    validationError: 'Se debe proporcionar un valor válido',
  },
  password: {
    maskedText: '[entrada oculta]',
    helpToggle: 'alternar visibilidad',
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
