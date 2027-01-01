import { createLocalizedPrompts } from '../create.ts';
import type { Locale } from '../types.ts';

export const locale: Locale = {
  confirm: {
    yesLabel: 'Oui',
    noLabel: 'Non',
    invalidAnswer: (oui, non) => `La réponse doit être « ${oui} » ou « ${non} »`,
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
    requiredError: 'Au moins une option doit être sélectionnée',
  },
  search: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
  },
  rawlist: {
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
  },
  editor: {
    helpLaunch: 'ouvrir votre éditeur',
    validationError: 'Une valeur valide doit être fournie',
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
