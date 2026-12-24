import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

function Rig() {
  const group = useRef<THREE.Group>(null);
  const { pointer } = useThree();

  useFrame((state, delta) => {
    if (!group.current) return;
    const t = state.clock.elapsedTime;
    group.current.rotation.y += delta * 0.08;
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      pointer.y * -0.12,
      0.04,
    );
    group.current.position.x = THREE.MathUtils.lerp(group.current.position.x, pointer.x * 0.35, 0.03);
    group.current.rotation.z = Math.sin(t * 0.25) * 0.04;
  });

  return (
    <group ref={group}>
      {/* Large wireframe icosahedron — right upper */}
      <Float speed={1.4} rotationIntensity={0.6} floatIntensity={1.2}>
        <mesh position={[4.2, 1.6, -1.5]} scale={1.35}>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.55}
            wireframe
            transparent
            opacity={0.72}
          />
        </mesh>
      </Float>

      {/* Torus knot — left lower */}
      <Float speed={1.1} rotationIntensity={0.9} floatIntensity={1.4}>
        <mesh position={[-4.3, -1.5, -1.8]} scale={0.9}>
          <torusKnotGeometry args={[1, 0.28, 96, 16]} />
          <meshStandardMaterial
            color="#60a5fa"
            emissive="#003d99"
            emissiveIntensity={0.8}
            metalness={0.85}
            roughness={0.25}
            wireframe
            transparent
            opacity={0.55}
          />
        </mesh>
      </Float>

      {/* Dodecahedron — left upper */}
      <Float speed={1.7} rotationIntensity={1} floatIntensity={1.1}>
        <mesh position={[-4.0, 2.3, -2.2]} scale={0.62}>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial
            color="#93c5fd"
            emissive="#1d4ed8"
            emissiveIntensity={0.65}
            metalness={0.7}
            roughness={0.3}
            flatShading
            transparent
            opacity={0.65}
          />
        </mesh>
      </Float>

      {/* Glowing core + ring — right lower */}
      <Float speed={2} rotationIntensity={0.4} floatIntensity={0.9}>
        <group position={[3.9, -1.9, -1.2]} rotation={[0.6, 0.4, 0]}>
          <mesh>
            <sphereGeometry args={[0.34, 32, 32]} />
            <meshStandardMaterial
              color="#7dd3fc"
              emissive="#38bdf8"
              emissiveIntensity={2.2}
              roughness={0.15}
              metalness={0.2}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2.4, 0.2, 0]}>
            <torusGeometry args={[0.78, 0.025, 12, 80]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#0284c7"
              emissiveIntensity={1.6}
              transparent
              opacity={0.85}
            />
          </mesh>
        </group>
      </Float>

      {/* Small floating nodes */}
      {[
        [-2.4, 0.4, -0.8, 0.16],
        [2.7, 0.1, -0.6, 0.12],
        [-1.9, -2.3, -1.1, 0.1],
        [1.8, 2.6, -1.6, 0.11],
      ].map(([x, y, z, s], i) => (
        <Float key={i} speed={1.2 + i * 0.2} floatIntensity={1.5}>
          <mesh position={[x, y, z]} scale={s}>
            <octahedronGeometry args={[1, 0]} />
            <meshStandardMaterial
              color="#bfdbfe"
              emissive="#38bdf8"
              emissiveIntensity={1.2}
              wireframe
              transparent
              opacity={0.7}
            />
          </mesh>
        </Float>
      ))}
    </group>
  );
}

export default function LoginScene3D() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 9], fov: 42 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        style={{ position: 'absolute', inset: 0 }}
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[4, 6, 6]} intensity={1.3} color="#dbeafe" />
        <pointLight position={[-6, -3, 2]} intensity={18} color="#0284c7" distance={16} />
        <pointLight position={[6, 4, -2]} intensity={14} color="#38bdf8" distance={16} />
        <Rig />
        <Sparkles count={90} scale={[13, 7.5, 5]} size={2.2} speed={0.35} color="#7dd3fc" opacity={0.6} />
      </Canvas>
    </div>
  );
}
