import { Suspense, lazy } from 'react';
import { useCanUse3D } from './canUse3D';

const OrbCanvas = lazy(() => import('./TechOrb3DCanvas'));

export function TechOrb3D({ size = 34 }: { size?: number }) {
  const ok = useCanUse3D();
  const fallback = (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{
        width: size,
        height: size,
        background:
          'radial-gradient(circle at 32% 30%, #7dd3fc 0%, #0284c7 42%, #00288e 78%, transparent 82%)',
        boxShadow: '0 0 16px rgba(56,189,248,.55)',
      }}
      aria-hidden="true"
    />
  );
  if (!ok) return fallback;
  return (
    <Suspense fallback={fallback}>
      <OrbCanvas size={size} />
    </Suspense>
  );
}
