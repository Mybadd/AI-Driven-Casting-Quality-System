
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'

export default function Casting3DViewer() {
  const mountRef = useRef<HTMLDivElement>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const controlsRef = useRef<OrbitControls | null>(null)
  const importedRef = useRef<THREE.Group | null>(null)
  const sampleRef = useRef<THREE.Group | null>(null)

  const [fileName, setFileName] = useState('')
  const [message, setMessage] = useState('Sample casting loaded.')
  const [showGating, setShowGating] = useState(true)
  const [showRiser, setShowRiser] = useState(true)
  const [showMold, setShowMold] = useState(false)

  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#101827')

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      2000
    )
    camera.position.set(7, 6, 9)
    cameraRef.current = camera

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(container.clientWidth, container.clientHeight)
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.target.set(0, 0.5, 0)
    controlsRef.current = controls

    scene.add(new THREE.AmbientLight(0xffffff, 1.5))

    const light = new THREE.DirectionalLight(0xffffff, 2.5)
    light.position.set(5, 10, 7)
    scene.add(light)

    const grid = new THREE.GridHelper(20, 20, 0x52647c, 0x29384c)
    grid.position.y = -1.3
    scene.add(grid)

    const sample = new THREE.Group()
    sampleRef.current = sample
    scene.add(sample)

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

    const body = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 2.5), metal)
    body.position.y = 0.2
    sample.add(body)

    const riserGroup = new THREE.Group()
    riserGroup.name = 'riser'
    const riser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.58, 1.4, 32),
      gateMaterial
    )
    riser.position.set(0.8, 1.65, 0)
    riserGroup.add(riser)
    sample.add(riserGroup)

    const gatingGroup = new THREE.Group()
    gatingGroup.name = 'gating'

    const sprue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.32, 1.7, 24),
      gateMaterial
    )
    sprue.position.set(-2.35, 0.15, 0)
    sprue.rotation.z = Math.PI / 2
    gatingGroup.add(sprue)

    const ingate = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 0.22, 0.3),
      gateMaterial
    )
    ingate.position.set(-1.55, 0.2, 0)
    gatingGroup.add(ingate)
    sample.add(gatingGroup)

    const mold = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.8, 3.3),
      new THREE.MeshStandardMaterial({
        color: '#55aaff',
        transparent: true,
        opacity: 0.12,
        wireframe: true
      })
    )
    mold.position.y = 0.3
    mold.name = 'mold'
    sample.add(mold)

    const imported = new THREE.Group()
    importedRef.current = imported
    imported.visible = false
    scene.add(imported)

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
      controlsRef.current = null
      cameraRef.current = null
      importedRef.current = null
      sampleRef.current = null

      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose()
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material]
          materials.forEach((material) => material.dispose())
        }
      })

      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    const sample = sampleRef.current
    if (!sample) return
    sample.getObjectByName('riser')!.visible = showRiser
    sample.getObjectByName('gating')!.visible = showGating
    sample.getObjectByName('mold')!.visible = showMold
  }, [showGating, showRiser, showMold])

  const fitCamera = (object: THREE.Object3D) => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return

    const bounds = new THREE.Box3().setFromObject(object)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    const maxDimension = Math.max(size.x, size.y, size.z, 1)
    const distance = maxDimension * 2.2

    camera.position.set(
      center.x + distance,
      center.y + distance * 0.7,
      center.z + distance
    )
    camera.near = Math.max(maxDimension / 1000, 0.01)
    camera.far = maxDimension * 100
    camera.updateProjectionMatrix()
    controls.target.copy(center)
    controls.update()
  }

  const clearImported = () => {
    const imported = importedRef.current
    if (!imported) return
    imported.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose()
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material]
        materials.forEach((material) => material.dispose())
      }
    })
    imported.clear()
    imported.visible = false
  }

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    const imported = importedRef.current

    if (!imported) return

    try {
      clearImported()
      let model: THREE.Object3D

      if (extension === 'stl') {
        const buffer = await file.arrayBuffer()
        const geometry = new STLLoader().parse(buffer)
        geometry.computeVertexNormals()
        model = new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({
            color: '#91b7d9',
            metalness: 0.55,
            roughness: 0.38
          })
        )
      } else if (extension === 'obj') {
        const text = await file.text()
        model = new OBJLoader().parse(text)
        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.material = new THREE.MeshStandardMaterial({
              color: '#91b7d9',
              metalness: 0.55,
              roughness: 0.38
            })
            object.geometry.computeVertexNormals()
          }
        })
      } else {
        setMessage('Unsupported file. Please select an STL or OBJ file.')
        event.target.value = ''
        return
      }

      imported.add(model)

      const bounds = new THREE.Box3().setFromObject(model)
      const size = bounds.getSize(new THREE.Vector3())
      const center = bounds.getCenter(new THREE.Vector3())
      const maxDimension = Math.max(size.x, size.y, size.z)

      if (!Number.isFinite(maxDimension) || maxDimension === 0) {
        throw new Error('The imported model has no usable geometry.')
      }

      model.position.sub(center)
      model.scale.multiplyScalar(4 / maxDimension)

      imported.visible = true
      if (sampleRef.current) sampleRef.current.visible = false

      fitCamera(imported)
      setFileName(file.name)
      setMessage('Model imported successfully.')
    } catch (error) {
      clearImported()
      setMessage(
        error instanceof Error ? error.message : 'Could not load this model.'
      )
    }

    event.target.value = ''
  }

  const showSample = () => {
    clearImported()
    if (sampleRef.current) sampleRef.current.visible = true
    setFileName('')
    setMessage('Sample casting loaded.')
    if (sampleRef.current) fitCamera(sampleRef.current)
  }

  const resetCamera = () => {
    const camera = cameraRef.current
    const controls = controlsRef.current
    if (!camera || !controls) return

    const activeObject =
      importedRef.current?.visible ? importedRef.current : sampleRef.current

    if (activeObject) fitCamera(activeObject)
  }

  return (
    <section className="casting-3d-panel">
      <div className="casting-3d-heading">
        <div>
          <span className="eyebrow">CASTING SIMULATION</span>
          <h2>3D Casting Viewer</h2>
          <p>Inspect sample geometry or import your own casting model.</p>
        </div>
      </div>

      <div className="casting-3d-controls">
        <label className="primary-button">
          Upload STL / OBJ
          <input
            type="file"
            accept=".stl,.obj"
            onChange={handleFile}
            hidden
          />
        </label>

        <button type="button" className="secondary-button" onClick={showSample}>
          Load sample
        </button>

        <button type="button" className="secondary-button" onClick={resetCamera}>
          Reset camera
        </button>

        <label>
          <input
            type="checkbox"
            checked={showGating}
            onChange={(event) => setShowGating(event.target.checked)}
          /> Gating
        </label>

        <label>
          <input
            type="checkbox"
            checked={showRiser}
            onChange={(event) => setShowRiser(event.target.checked)}
          /> Riser
        </label>

        <label>
          <input
            type="checkbox"
            checked={showMold}
            onChange={(event) => setShowMold(event.target.checked)}
          /> Mold
        </label>
      </div>

      <div className="casting-3d-viewport" ref={mountRef} />

      <p className="casting-3d-note">
        {message} {fileName && `File: ${fileName}`}
      </p>
      <p className="casting-3d-note">
        Drag to rotate and scroll to zoom. Imported geometry is for visualization;
        it is not a validated casting or solidification simulation.
      </p>
    </section>
  )
}
