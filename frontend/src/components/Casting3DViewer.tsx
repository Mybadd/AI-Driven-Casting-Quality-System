import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export default function Casting3DViewer() {
  const mountRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#101827')

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    )
    camera.position.set(7, 6, 9)

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(container.clientWidth, container.clientHeight)
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.target.set(0, 0.5, 0)

    scene.add(new THREE.AmbientLight(0xffffff, 1.5))

    const light = new THREE.DirectionalLight(0xffffff, 2.5)
    light.position.set(5, 10, 7)
    scene.add(light)

    const grid = new THREE.GridHelper(20, 20, 0x52647c, 0x29384c)
    grid.position.y = -1.3
    scene.add(grid)

    const group = new THREE.Group()
    scene.add(group)

    const metal = new THREE.MeshStandardMaterial({
      color: '#b9c5d3',
      metalness: 0.75,
      roughness: 0.3
    })

    const gateMaterial = new THREE.MeshStandardMaterial({
      color: '#e8a34b',
      metalness: 0.55,
      roughness: 0.35
    })

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(4, 1.5, 2.5),
      metal
    )
    body.position.y = 0.2
    group.add(body)

    const riser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.58, 1.4, 32),
      gateMaterial
    )
    riser.position.set(0.8, 1.65, 0)
    group.add(riser)

    const sprue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.32, 1.7, 24),
      gateMaterial
    )
    sprue.position.set(-2.35, 0.15, 0)
    sprue.rotation.z = Math.PI / 2
    group.add(sprue)

    const ingate = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.22, 0.3),
      gateMaterial
    )
    ingate.position.set(-1.55, 0.2, 0)
    group.add(ingate)

    let frame = 0

    const animate = () => {
      frame = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth
      const height = container.clientHeight
      if (!width || !height) return

      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    })
    resizeObserver.observe(container)

    return () => {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      controls.dispose()

      group.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material]
          materials.forEach((material) => material.dispose())
        }
      })

      metal.dispose()
      gateMaterial.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <section className="casting-3d-panel">
      <div className="casting-3d-heading">
        <div>
          <span className="eyebrow">CASTING SIMULATION</span>
          <h2>3D Casting Viewer</h2>
          <p>Interactive sample casting with gating and riser visualization.</p>
        </div>
      </div>

      <div className="casting-3d-viewport" ref={mountRef} />

      <p className="casting-3d-note">
        Sample geometry for visualization only. Drag to rotate and scroll to zoom.
        This is not a validated solidification simulation.
      </p>
    </section>
  )
}
