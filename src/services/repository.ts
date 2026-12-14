import type { DataRepository } from '../types';
import { LocalStorageRepository } from './localStorageRepository';

export function resolveRepository(): DataRepository {
  return new LocalStorageRepository();
}
