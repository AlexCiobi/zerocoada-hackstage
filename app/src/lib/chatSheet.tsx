import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

import type { Card } from '../../../shared/types';

/** Un mesaj deja schimbat (de ex. întrebarea rapidă de pe Acum), cu fișele asistentului păstrate. */
export type ChatSeedMessage = { role: 'user' | 'assistant'; content: string; cards?: Card[] };

type Ctx = {
  visible: boolean;
  /** Conversația de preluat; seedKey se schimbă la fiecare preluare (chatul se reinițializează cu ea). */
  seed: ChatSeedMessage[] | null;
  seedKey: number;
  open: (seed?: ChatSeedMessage[]) => void;
  close: () => void;
};

const ChatSheetContext = createContext<Ctx | null>(null);

export function ChatSheetProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [seed, setSeed] = useState<ChatSeedMessage[] | null>(null);
  const [seedKey, setSeedKey] = useState(0);

  const last = useRef('');
  const open = useCallback((s?: ChatSeedMessage[]) => {
    const k = s?.length ? JSON.stringify(s) : '';
    // aceeași preluare de două ori: păstrăm conversația în care omul a continuat
    if (k && k !== last.current) {
      last.current = k;
      setSeed(s ?? null);
      setSeedKey((k) => k + 1);
    }
    setVisible(true);
  }, []);
  const close = useCallback(() => setVisible(false), []);

  return <ChatSheetContext.Provider value={{ visible, seed, seedKey, open, close }}>{children}</ChatSheetContext.Provider>;
}

export function useChatSheet(): Ctx {
  const ctx = useContext(ChatSheetContext);
  if (!ctx) throw new Error('useChatSheet în afara ChatSheetProvider');
  return ctx;
}
