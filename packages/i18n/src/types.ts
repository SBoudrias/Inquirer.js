/**
 * Localized strings for the confirm prompt
 */
export interface ConfirmStrings {
  /** Label for "Yes" — also the keyword accepted as "yes" (prefix-matched) */
  yesLabel: string;
  /** Label for "No" — also the keyword accepted as "no" (prefix-matched) */
  noLabel: string;
  /** Message shown when the submitted input matches no keyword (receives the localized labels) */
  invalidAnswer: (yesLabel: string, noLabel: string) => string;
}

/**
 * Localized strings for the select prompt
 */
export interface SelectStrings {
  /** Help text for navigation keys */
  helpNavigate: string;
  /** Help text for selection key */
  helpSelect: string;
  /**
   * Message shown when submitting a disabled choice. Optional: a locale that
   * omits it keeps the English default.
   */
  disabledError?: string;
}

/**
 * Localized strings for the checkbox prompt
 */
export interface CheckboxStrings {
  /** Help text for navigation keys */
  helpNavigate: string;
  /** Help text for selection key */
  helpSelect: string;
  /** Help text for submit key */
  helpSubmit: string;
  /** Help text for "select all" key */
  helpAll: string;
  /** Help text for "invert selection" key */
  helpInvert: string;
  /**
   * Message shown when trying to toggle a disabled choice. Optional: a locale
   * that omits it keeps the English default.
   */
  disabledError?: string;
  /**
   * Message shown when submitting a required prompt with nothing selected.
   * Optional: a locale that omits it keeps the English default.
   */
  requiredError?: string;
  /**
   * Message shown when `validate` rejects the selection without a message.
   * Optional: a locale that omits it keeps the English default.
   */
  validationError?: string;
}

/**
 * Localized strings for the search prompt
 */
export interface SearchStrings {
  /** Help text for navigation keys */
  helpNavigate: string;
  /** Help text for selection key */
  helpSelect: string;
  /**
   * Message shown when submitting a disabled choice. Optional: a locale that
   * omits it keeps the English default.
   */
  disabledError?: string;
  /**
   * Message shown when `validate` rejects the chosen option without a
   * message. Optional: a locale that omits it keeps the English default.
   */
  validationError?: string;
  /**
   * Message shown in place of the choices when the source returns none.
   * Optional: a locale that omits it keeps the English default.
   */
  noResults?: string;
  /**
   * Message shown when the source fails without an error message of its own.
   * Optional: a locale that omits it keeps the English default.
   */
  searchFailed?: string;
}

/**
 * Localized strings for the rawlist prompt
 */
export interface RawlistStrings {
  /** Message shown when trying to submit a disabled choice */
  disabledError: string;
  /**
   * Message shown when submitting an empty line. Optional: a locale that
   * omits it keeps the English default.
   */
  emptyError?: string;
  /**
   * Message shown when the submitted key matches no choice (receives the
   * typed key, styled). Optional: a locale that omits it keeps the English
   * default.
   */
  invalidChoice?: (value: string) => string;
}

/**
 * Localized strings for the expand prompt. Every key is optional: a locale
 * that omits one keeps the English default.
 */
export interface ExpandStrings {
  /** Message shown when submitting an empty line with no default */
  emptyError?: string;
  /** Message shown when the submitted key matches no choice (receives the typed key, styled) */
  invalidChoice?: (value: string) => string;
}

/**
 * Localized strings for the editor prompt
 */
export interface EditorStrings {
  /** Help text for the key that opens the editor */
  helpLaunch: string;
  /** Message shown when the submitted value fails validation without an explicit message */
  validationError: string;
}

/**
 * Localized strings for the password prompt
 */
export interface PasswordStrings {
  /** Text shown instead of typed input to indicate it is hidden */
  maskedText: string;
  /** Help text for the key that toggles mask visibility */
  helpToggle: string;
  /**
   * Message shown when `validate` rejects the value without a message.
   * Optional: a locale that omits it keeps the English default.
   */
  validationError?: string;
}

/**
 * Localized strings for the input prompt. Every key is optional: a locale
 * that omits one keeps the English default.
 */
export type InputStrings = {
  /** Message shown when a `required` prompt is submitted empty */
  requiredError?: string;
  /** Message shown when `validate` rejects the value without a message */
  validationError?: string;
  /** Message shown when the answer does not match `pattern` and no `patternError` is set */
  patternError?: string;
};

/**
 * Localized strings for the number prompt. Every key is optional: a locale
 * that omits one keeps the English default.
 */
export type NumberStrings = {
  /**
   * Message shown when the answer is not a number, or `validate` rejects it
   * without a message
   */
  validationError?: string;
  /** Message shown when the answer is below `min` and no `max` is set */
  minError?: (min: number) => string;
  /** Message shown when the answer is above `max` and no `min` is set */
  maxError?: (max: number) => string;
  /** Message shown when the answer is outside `min`..`max`, both set */
  rangeError?: (min: number, max: number) => string;
  /** Message shown when the answer is off `step`; receives `min` only when it is set */
  stepError?: (step: number, min?: number) => string;
};

/**
 * Complete locale definition containing all prompt strings
 */
export interface Locale {
  confirm: ConfirmStrings;
  select: SelectStrings;
  checkbox: CheckboxStrings;
  search: SearchStrings;
  /** Optional: a locale that omits it keeps the English expand prompt */
  expand?: ExpandStrings;
  rawlist: RawlistStrings;
  editor: EditorStrings;
  password: PasswordStrings;
  /** Optional: a locale that omits it keeps the English input strings. */
  input?: InputStrings;
  /** Optional: a locale that omits it keeps the English number strings. */
  number?: NumberStrings;
}
