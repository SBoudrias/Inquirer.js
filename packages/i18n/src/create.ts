import {
  checkbox as checkboxPrompt,
  confirm as confirmPrompt,
  editor as editorPrompt,
  expand as expandPrompt,
  input as inputPrompt,
  number as numberPrompt,
  password as passwordPrompt,
  rawlist as rawlistPrompt,
  search as searchPrompt,
  select as selectPrompt,
} from '@inquirer/prompts';
import { makeTheme } from '@inquirer/core';
import type { Locale } from './types.ts';

export type { Locale } from './types.ts';

// Extract config types from the prompt functions
type ConfirmConfig = Parameters<typeof confirmPrompt>[0];
type SelectConfig<Value> = Parameters<typeof selectPrompt<Value>>[0];
type CheckboxConfig<Value> = Parameters<typeof checkboxPrompt<Value>>[0];
type SearchConfig<Value> = Parameters<typeof searchPrompt<Value>>[0];
type ExpandConfig<Value> = Parameters<typeof expandPrompt<Value>>[0];
type RawlistConfig<Value> = Parameters<typeof rawlistPrompt<Value>>[0];
type EditorConfig = Parameters<typeof editorPrompt>[0];
type InputConfig = Parameters<typeof inputPrompt>[0];
type NumberConfig<Required extends boolean = boolean> = Parameters<
  typeof numberPrompt<Required>
>[0];
type PasswordConfig = Parameters<typeof passwordPrompt>[0];
type Context = Parameters<typeof confirmPrompt>[1];

/** Help-line renderer: receives key/label pairs, returns the line (or nothing). */
type KeysHelpTip = (keys: Array<[string, string]>) => string | undefined;

/** A theme carrying only a help-line renderer. */
type KeysHelpTipTheme = { style: { keysHelpTip: KeysHelpTip } };

/**
 * The user's keysHelpTip formatter from `config.theme`, or core's default
 * renderer when they gave none.
 *
 * Merged through `makeTheme` because `config.theme` is a `PartialDeep`, which
 * widens function members to `{}` and loses their signature — `makeTheme`
 * returns the fully typed theme, restoring it.
 */
function resolveKeysHelpTip(
  userTheme: { style?: { keysHelpTip?: object | undefined } | undefined } | undefined,
): KeysHelpTip {
  const theme = makeTheme<KeysHelpTipTheme>(userTheme);
  return theme.style.keysHelpTip;
}

/**
 * Wrap a help-line renderer so it receives the labels translated into the
 * active locale instead of the prompt's built-in English ones.
 */
function localizedKeysHelpTip(
  keysHelpTip: KeysHelpTip,
  translate: (label: string) => string,
): KeysHelpTip {
  return (keys) =>
    keysHelpTip(keys.map(([key, label]): [string, string] => [key, translate(label)]));
}

/**
 * The user's theme minus its `keysHelpTip`: the wrapper installs its own
 * composing formatter, which already delegates to the user's one with
 * translated labels. Keeping the original in the merge would override the
 * composer and pass English labels straight through.
 */
function themeWithoutKeysHelpTip<
  T extends { style?: { keysHelpTip?: unknown } | undefined },
>(theme: T): T {
  const style = { ...theme.style };
  delete style.keysHelpTip;
  return { ...theme, style };
}

/** Translate the select prompt's built-in help labels. */
function translateSelectLabel(strings: Locale['select'], label: string): string {
  if (label === 'navigate') return strings.helpNavigate;
  if (label === 'select') return strings.helpSelect;
  return label;
}

/** Translate the checkbox prompt's built-in help labels. */
function translateCheckboxLabel(strings: Locale['checkbox'], label: string): string {
  if (label === 'navigate') return strings.helpNavigate;
  if (label === 'select') return strings.helpSelect;
  if (label === 'submit') return strings.helpSubmit;
  if (label === 'all') return strings.helpAll;
  if (label === 'invert') return strings.helpInvert;
  return label;
}

/** Translate the search prompt's built-in help labels. */
function translateSearchLabel(strings: Locale['search'], label: string): string {
  if (label === 'navigate') return strings.helpNavigate;
  if (label === 'select') return strings.helpSelect;
  return label;
}

/** Translate the password prompt's built-in help labels. */
function translatePasswordLabel(strings: Locale['password'], label: string): string {
  if (label === 'toggle visibility') return strings.helpToggle;
  return label;
}

/** Translate the editor prompt's built-in help labels. */
function translateEditorLabel(strings: Locale['editor'], label: string): string {
  if (label === 'launch your editor') return strings.helpLaunch;
  return label;
}

/**
 * The prompt wrappers of a locale: the prompts, with its strings applied.
 * The list prompts keep the `const` type parameter of the prompts they wrap,
 * so inline choice values resolve to their literal types as they do with
 * `@inquirer/prompts`.
 */
type LocalizedPrompts = {
  confirm(this: void, config: ConfirmConfig, context?: Context): Promise<boolean>;
  select<const Value>(
    this: void,
    config: SelectConfig<Value>,
    context?: Context,
  ): Promise<Value>;
  checkbox<const Value>(
    this: void,
    config: CheckboxConfig<Value>,
    context?: Context,
  ): Promise<Value[]>;
  search<const Value>(
    this: void,
    config: SearchConfig<Value>,
    context?: Context,
  ): Promise<Value>;
  expand<const Value>(
    this: void,
    config: ExpandConfig<Value>,
    context?: Context,
  ): Promise<Value>;
  rawlist<const Value>(
    this: void,
    config: RawlistConfig<Value>,
    context?: Context,
  ): Promise<Value>;
  editor(this: void, config: EditorConfig, context?: Context): Promise<string>;
  input(this: void, config: InputConfig, context?: Context): Promise<string>;
  number<Required extends boolean = boolean>(
    this: void,
    config: NumberConfig<Required>,
    context?: Context,
  ): Promise<Required extends true ? number : number | undefined>;
  password(this: void, config: PasswordConfig, context?: Context): Promise<string>;
};

/**
 * Factory function that creates localized prompt wrappers for a given locale.
 *
 * @param locale - The locale object containing all localized strings
 * @returns An object containing all prompt functions with localization applied
 */
export function createLocalizedPrompts(locale: Locale): LocalizedPrompts {
  return {
    confirm(this: void, config: ConfirmConfig, context?: Context) {
      // The labels are the keywords: confirm shows their first character in
      // the hint, matches them prefix-based, and displays the label once done.
      // Locale strings are the defaults; config.theme overrides them.
      const theme = makeTheme(
        {
          keywords: {
            yes: locale.confirm.yesLabel,
            no: locale.confirm.noLabel,
            error: ({ yes, no }: { yes: string; no: string }) =>
              locale.confirm.invalidAnswer(yes, no),
          },
        },
        config.theme,
      );

      return confirmPrompt({ ...config, theme }, context);
    },

    select<Value>(this: void, config: SelectConfig<Value>, context?: Context) {
      const localeTheme = {
        style: {
          keysHelpTip: localizedKeysHelpTip(resolveKeysHelpTip(config.theme), (label) =>
            translateSelectLabel(locale.select, label),
          ),
        },
        i18n: { disabledError: locale.select.disabledError },
      };
      const theme = makeTheme(localeTheme, themeWithoutKeysHelpTip(config.theme ?? {}));

      return selectPrompt({ ...config, theme }, context);
    },

    checkbox<Value>(this: void, config: CheckboxConfig<Value>, context?: Context) {
      const localeTheme = {
        style: {
          keysHelpTip: localizedKeysHelpTip(resolveKeysHelpTip(config.theme), (label) =>
            translateCheckboxLabel(locale.checkbox, label),
          ),
        },
        i18n: {
          disabledError: locale.checkbox.disabledError,
          requiredError: locale.checkbox.requiredError,
          validationError: locale.checkbox.validationError,
        },
      };
      const theme = makeTheme(localeTheme, themeWithoutKeysHelpTip(config.theme ?? {}));

      return checkboxPrompt({ ...config, theme }, context);
    },

    search<Value>(this: void, config: SearchConfig<Value>, context?: Context) {
      const localeTheme = {
        style: {
          keysHelpTip: localizedKeysHelpTip(resolveKeysHelpTip(config.theme), (label) =>
            translateSearchLabel(locale.search, label),
          ),
        },
        i18n: {
          disabledError: locale.search.disabledError,
          validationError: locale.search.validationError,
          noResults: locale.search.noResults,
          searchFailed: locale.search.searchFailed,
        },
      };
      const theme = makeTheme(localeTheme, themeWithoutKeysHelpTip(config.theme ?? {}));

      return searchPrompt({ ...config, theme }, context);
    },

    expand<Value>(this: void, config: ExpandConfig<Value>, context?: Context) {
      const localeTheme = {
        i18n: {
          emptyError: locale.expand?.emptyError,
          invalidChoice: locale.expand?.invalidChoice,
        },
      };
      const theme = makeTheme(localeTheme, config.theme);

      return expandPrompt({ ...config, theme }, context);
    },

    rawlist<Value>(this: void, config: RawlistConfig<Value>, context?: Context) {
      const localeTheme = {
        i18n: {
          disabledError: locale.rawlist.disabledError,
          emptyError: locale.rawlist.emptyError,
          invalidChoice: locale.rawlist.invalidChoice,
        },
      };
      const theme = makeTheme(localeTheme, config.theme);

      return rawlistPrompt({ ...config, theme }, context);
    },

    editor(this: void, config: EditorConfig, context?: Context) {
      const localeTheme = {
        style: {
          keysHelpTip: localizedKeysHelpTip(resolveKeysHelpTip(config.theme), (label) =>
            translateEditorLabel(locale.editor, label),
          ),
          validationError: locale.editor.validationError,
        },
      };
      const theme = makeTheme(localeTheme, themeWithoutKeysHelpTip(config.theme ?? {}));

      return editorPrompt({ ...config, theme }, context);
    },

    input(this: void, config: InputConfig, context?: Context) {
      const localeTheme = {
        i18n: {
          requiredError: locale.input?.requiredError,
          validationError: locale.input?.validationError,
          patternError: locale.input?.patternError,
        },
      };
      const theme = makeTheme(localeTheme, config.theme);

      return inputPrompt({ ...config, theme }, context);
    },

    number<Required extends boolean = boolean>(
      this: void,
      config: NumberConfig<Required>,
      context?: Context,
    ) {
      const localeTheme = {
        i18n: {
          validationError: locale.number?.validationError,
          minError: locale.number?.minError,
          maxError: locale.number?.maxError,
          rangeError: locale.number?.rangeError,
          stepError: locale.number?.stepError,
        },
      };
      const theme = makeTheme(localeTheme, config.theme);

      return numberPrompt({ ...config, theme }, context);
    },

    password(this: void, config: PasswordConfig, context?: Context) {
      const localeTheme = {
        style: {
          maskedText: locale.password.maskedText,
          keysHelpTip: localizedKeysHelpTip(resolveKeysHelpTip(config.theme), (label) =>
            translatePasswordLabel(locale.password, label),
          ),
        },
        i18n: { validationError: locale.password.validationError },
      };
      const theme = makeTheme(localeTheme, themeWithoutKeysHelpTip(config.theme ?? {}));

      return passwordPrompt({ ...config, theme }, context);
    },
  };
}
