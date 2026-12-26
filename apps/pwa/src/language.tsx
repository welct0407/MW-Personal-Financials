import {createContext, useContext} from 'react';

export type Language = 'en' | 'th';
export type Label = readonly [english: string, thai: string];
export type Translate = (...label: Label) => string;

/** The person's own language once they are signed in; before that, the device's. */
export const deviceLanguage: Language = navigator.language.toLowerCase().startsWith('th') ? 'th' : 'en';
export const LanguageContext = createContext<Language>('en');
export function useLanguage(): {language: Language; t: Translate} {
  const language = useContext(LanguageContext);
  return {language, t: (english, thai) => language === 'th' ? thai : english};
}
