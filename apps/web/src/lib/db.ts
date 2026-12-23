import type { Db, User } from './types';

export interface AppSnapshot extends Db {
  currentUser: User | null;
  ready: boolean;
}

type Listener = () => void;
const listeners = new Set<Listener>();

const EMPTY: AppSnapshot = {
  version: 1,
  users: [],
  tasks: [],
  entries: [],
  invites: [],
  apiTokens: [],
  nextTaskNumber: 110,
  currentUser: null,
  ready: false,
};

let state: AppSnapshot = EMPTY;

export function subscribe(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getDb(): AppSnapshot {
  return state;
}

export function setSnapshot(patch: Partial<AppSnapshot>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function resetSnapshotLoggedOut() {
  state = { ...EMPTY, ready: true };
  listeners.forEach((fn) => fn());
}

