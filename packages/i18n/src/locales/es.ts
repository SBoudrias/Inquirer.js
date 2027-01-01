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
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
  },
  checkbox: {
    helpNavigate: 'navegar',
    helpSelect: 'seleccionar',
    helpSubmit: 'enviar',
    helpAll: 'todos',
    helpInvert: 'invertir',
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
    requiredError: 'Se debe seleccionar al menos una opción',
    validationError: 'Se debe hacer una selección válida',
  },
  search: {
    helpNavigate: 'navegar',
    helpSelect: 'seleccionar',
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
    validationError: 'Se debe seleccionar una opción válida',
    noResults: 'No se encontraron resultados',
    searchFailed: 'La búsqueda falló',
  },
  expand: {
    emptyError: 'Se debe introducir una tecla',
    invalidChoice: (key) => `Ninguna opción tiene la tecla "${key}"`,
  },
  rawlist: {
    disabledError: 'Esta opción está deshabilitada y no se puede seleccionar.',
    emptyError: 'Se debe introducir una tecla',
    invalidChoice: (key) => `Ninguna opción tiene la tecla "${key}"`,
  },
  editor: {
    helpLaunch: 'abrir el editor',
    validationError: 'Se debe proporcionar un valor válido',
  },
  password: {
    maskedText: '[entrada oculta]',
    helpToggle: 'alternar visibilidad',
    validationError: 'Se debe proporcionar un valor válido',
  },
  input: {
    requiredError: 'Se debe proporcionar un valor',
    validationError: 'Se debe proporcionar un valor válido',
    patternError: 'El valor no coincide con el patrón esperado',
  },
  number: {
    validationError: 'Se debe proporcionar un número válido',
    minError: (min) => `El valor debe ser como mínimo ${min}`,
    maxError: (max) => `El valor debe ser como máximo ${max}`,
    rangeError: (min, max) => `El valor debe estar entre ${min} y ${max}`,
    stepError: (step, min) =>
      `El valor debe ser un múltiplo de ${step}${min == null ? '' : ` a partir de ${min}`}`,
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
