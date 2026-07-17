import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { TestCube } from '../components/TestCube'

export function Scene() {
  return (
    <Canvas camera={{ position: [3, 3, 3], fov: 50 }}>
      <color attach="background" args={['#16171d']} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 5, 5]} intensity={1} />
      <TestCube />
      <OrbitControls />
    </Canvas>
  )
}
