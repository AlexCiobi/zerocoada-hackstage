import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import type { User } from '../../../shared/types';
import { supabase } from './supabase';

type LocalUser = Pick<User, 'id' | 'name'>;
export type SyncState = 'local' | 'saving' | 'saved' | 'error';

type Ctx = {
  user: LocalUser | null;
  ready: boolean;
  sync: SyncState;
  signIn: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const KEY = 'zerocoada.user';
const UserContext = createContext<Ctx | null>(null);

// UUID v4 fără pachet în plus (Hermes nu are crypto.randomUUID).
function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

async function saveRow(u: LocalUser): Promise<SyncState> {
  if (!supabase) return 'local';
  const { error } = await supabase
    .from('users')
    .upsert({ id: u.id, name: u.name, updated_at: new Date().toISOString() }, { onConflict: 'id' });
  if (error) console.warn('users upsert:', error.message);
  return error ? 'error' : 'saved';
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<LocalUser | null>(null);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<SyncState>('local');

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) {
          const u = JSON.parse(raw) as LocalUser;
          setUser(u);
          // Rândul se rescrie la pornire, ca să existe și dacă baza a venit după intrare.
          // În fundal: cu rețea proastă, aplicația nu are voie să stea pe ecran negru până răspunde Supabase.
          if (supabase) {
            setSync('saving');
            saveRow(u).then(setSync, () => setSync('error'));
          }
        }
      } catch (e) {
        console.warn('citire utilizator:', e);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const signIn = useCallback(async (name: string) => {
    const u: LocalUser = { id: newId(), name: name.trim() };
    await AsyncStorage.setItem(KEY, JSON.stringify(u));
    setUser(u);
    setSync(supabase ? 'saving' : 'local');
    setSync(await saveRow(u));
  }, []);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(KEY);
    setUser(null);
    setSync('local');
  }, []);

  return <UserContext.Provider value={{ user, ready, sync, signIn, signOut }}>{children}</UserContext.Provider>;
}

export function useUser(): Ctx {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useUser în afara UserProvider');
  return ctx;
}
