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
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
  },
  checkbox: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
    helpSubmit: 'soumettre',
    helpAll: 'tout',
    helpInvert: 'inverser',
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
    requiredError: 'Au moins une option doit être sélectionnée',
    validationError: 'Une sélection valide doit être faite',
  },
  search: {
    helpNavigate: 'naviguer',
    helpSelect: 'sélectionner',
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
    validationError: 'Une option valide doit être sélectionnée',
    noResults: 'Aucun résultat trouvé',
    searchFailed: 'La recherche a échoué',
  },
  expand: {
    emptyError: 'Une touche doit être saisie',
    invalidChoice: (touche) => `Aucune option n'a la touche « ${touche} »`,
  },
  rawlist: {
    disabledError: 'Cette option est désactivée et ne peut pas être sélectionnée.',
    emptyError: 'Une touche doit être saisie',
    invalidChoice: (touche) => `Aucune option n'a la touche « ${touche} »`,
  },
  editor: {
    helpLaunch: 'ouvrir votre éditeur',
    validationError: 'Une valeur valide doit être fournie',
  },
  password: {
    maskedText: '[saisie masquée]',
    helpToggle: 'afficher/masquer',
    validationError: 'Une valeur valide doit être fournie',
  },
  input: {
    requiredError: 'Une valeur doit être fournie',
    validationError: 'Une valeur valide doit être fournie',
    patternError: 'La valeur ne correspond pas au format attendu',
  },
  number: {
    validationError: 'Un nombre valide doit être fourni',
    minError: (min) => `La valeur doit être supérieure ou égale à ${min}`,
    maxError: (max) => `La valeur doit être inférieure ou égale à ${max}`,
    rangeError: (min, max) => `La valeur doit être comprise entre ${min} et ${max}`,
    stepError: (step, min) =>
      `La valeur doit être un multiple de ${step}${min == null ? '' : ` à partir de ${min}`}`,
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
