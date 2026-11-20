import {createContext,useContext} from 'react';
import {translations} from './translations';

export const languageNames = {en: 'English', mr: 'मराठी', hi: 'हिन्दी'} as const;
export type Language = keyof typeof languageNames;
export const locales: Record<Language, string> = {en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN'};
export const LanguageContext = createContext<Language>('en');

export function isLanguage(value: unknown): value is Language {
 return typeof value === 'string' && Object.hasOwn(languageNames,value);
}

export function translate(language: Language, source: string, ...values: (string | number)[]): string {
 const entry = Object.hasOwn(translations,source) ? translations[source] : undefined;
 const message = language === 'en' ? source : (entry?.[language === 'mr' ? 0 : 1] ?? source);
 return message.replace(/\{(\d+)\}/g,(token,index)=>String(values[Number(index)] ?? token));
}

export function useTranslation() {
 const language = useContext(LanguageContext);
 return {
  locale: locales[language],
  t: (source: string,...values: (string | number)[])=>translate(language,source,...values),
 };
}
