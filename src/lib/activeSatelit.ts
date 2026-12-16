'use client';

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'gsja_active_satelit_id';
const EVENT_NAME = 'gsja:satelit-changed';

export function getStoredActiveSatelitId(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(STORAGE_KEY) || '';
}

export function setStoredActiveSatelitId(value: string | number | null) {
  if (typeof window === 'undefined') return;
  const str = value === null || value === undefined || value === '' ? '' : String(value);
  if (str) {
    window.localStorage.setItem(STORAGE_KEY, str);
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: str }));
}

export function useActiveSatelit() {
  const [activeSatelitId, setLocalId] = useState<string>('');

  useEffect(() => {
    setLocalId(getStoredActiveSatelitId());
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setLocalId(typeof detail === 'string' ? detail : getStoredActiveSatelitId());
    };
    window.addEventListener(EVENT_NAME, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
      window.removeEventListener('storage', handler);
    };
  }, []);

  const updateActiveSatelit = useCallback((value: string | number | null) => {
    setStoredActiveSatelitId(value);
  }, []);

  return { activeSatelitId, setActiveSatelit: updateActiveSatelit };
}
