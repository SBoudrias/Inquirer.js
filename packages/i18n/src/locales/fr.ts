import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: 'Oui',
    noLabel: 'Non',
    invalidAnswer: (oui, non) => `Répondez avec « ${oui} » ou « ${non} »`,
  },
  select: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
  },
  checkbox: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
    helpSubmit: 'soumettre',
    helpAll: 'tout',
    helpInvert: 'inverser',
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
    requiredError: 'Vous devez sélectionner au moins une option',
  },
  search: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
  },
  rawlist: {
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
  },
  editor: {
    helpLaunch: 'ouvrir votre éditeur',
    validationError: 'Vous devez fournir une valeur valide',
  },
  password: {
    maskedText: '[saisie masquée]',
    helpToggle: 'afficher/masquer',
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
