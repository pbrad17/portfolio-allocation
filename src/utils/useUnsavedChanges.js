import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppContext } from '../AppContext';
import { hasUserChanges } from './unsavedChanges';

// Counts edits since the session was last exported or loaded. Everything is in
// memory: client data must never be written to browser storage on this site.
export function useUnsavedChanges() {
  const { assumptions, accounts, customSecurities, quoteStatus, sessionEpoch } = useAppContext();
  const [count, setCount] = useState(0);
  const current = useRef(null);
  const saved = useRef(null); // as last exported or loaded
  const counted = useRef(null); // as of the last edit that was counted
  const epoch = useRef(sessionEpoch);

  useEffect(() => {
    const work = { assumptions, accounts, customSecurities };
    current.current = { work, quoteStatus };
    if (!saved.current || epoch.current !== sessionEpoch) {
      epoch.current = sessionEpoch;
      saved.current = work;
      counted.current = work;
    }
    // Wait for a pause so typing a name is one change, not one per keystroke
    const timer = setTimeout(() => {
      if (!hasUserChanges(saved.current, work, quoteStatus)) setCount(0);
      else if (hasUserChanges(counted.current, work, quoteStatus)) setCount(n => n + 1);
      counted.current = work;
    }, 600);
    return () => clearTimeout(timer);
  }, [assumptions, accounts, customSecurities, quoteStatus, sessionEpoch]);

  const hasUnsaved = useCallback(() => (
    hasUserChanges(saved.current, current.current.work, current.current.quoteStatus)
  ), []);

  const markSaved = useCallback(() => {
    saved.current = current.current.work;
    counted.current = current.current.work;
    setCount(0);
  }, []);

  useEffect(() => {
    const warn = (e) => { if (hasUnsaved()) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsaved]);

  return { count, hasUnsaved, markSaved };
}
