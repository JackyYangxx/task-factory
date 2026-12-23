import { useSyncExternalStore } from 'react';
import { getDb, subscribe } from './db';
import type { User } from './types';

export function useDb() {
  return useSyncExternalStore(subscribe, getDb, getDb);
}

export function useCurrentUser(): User | null {
  return useDb().currentUser;
}
