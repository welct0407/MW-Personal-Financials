import {createContext, useContext} from 'react';
import type {Label, Language} from './labels.ts';

export type {Label, Language} from './labels.ts';
export type Translate = (...label: Label) => string;

/** The person's own language once they are signed in; before that, the device's. */
export const deviceLanguage: Language = navigator.language.toLowerCase().startsWith('th') ? 'th' : 'en';
export const LanguageContext = createContext<Language>('en');
export function useLanguage(): {language: Language; t: Translate} {
  const language = useContext(LanguageContext);
  return {language, t: (english, thai) => language === 'th' ? thai : english};
}
