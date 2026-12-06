import type { Language } from '../index';
import es419 from './es-419';
import hi from './hi';
import ptBR from './pt-BR';

export type Catalog = Readonly<Record<string, string>>;

export const CATALOGS: Partial<Record<Language, Catalog>> = {
  'pt-BR': ptBR,
  'es-419': es419,
  hi,
};
