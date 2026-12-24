import { useEffect, useState } from 'react';

export function canUse3D(): boolean {
  if (import.meta.env.MODE === 'test') return false;
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function useCanUse3D(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(canUse3D());
  }, []);
  return ok;
}
