import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

function OrbMesh() {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  useFrame((state, delta) => {
    if (outer.current) {
      outer.current.rotation.y += delta * 0.9;
      outer.current.rotation.x += delta * 0.35;
    }
    if (inner.current) {
      inner.current.rotation.y -= delta * 0.6;
      const s = 1 + Math.sin(state.clock.elapsedTime * 2) * 0.06;
      inner.current.scale.setScalar(s);
    }
  });
  return (
    <group>
      <mesh ref={outer}>
        <icosahedronGeometry args={[1.05, 1]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={1.1}
          wireframe
          transparent
          opacity={0.9}
        />
      </mesh>
      <mesh ref={inner}>
        <sphereGeometry args={[0.42, 20, 20]} />
        <meshStandardMaterial color="#7dd3fc" emissive="#38bdf8" emissiveIntensity={1.8} roughness={0.2} />
      </mesh>
    </group>
  );
}

export default function TechOrb3DCanvas({ size = 34 }: { size?: number }) {
  return (
    <span
      className="inline-block shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 3.2], fov: 42 }}
        gl={{ antialias: true, alpha: true }}
        style={{ width: size, height: size, pointerEvents: 'none' }}
      >
        <ambientLight intensity={0.8} />
        <pointLight position={[3, 3, 3]} intensity={8} color="#bae6fd" />
        <OrbMesh />
      </Canvas>
    </span>
  );
}
