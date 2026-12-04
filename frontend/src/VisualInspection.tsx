import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  Contrast,
  Cpu,
  FileImage,
  ImageIcon,
  Layers3,
  LoaderCircle,
  ScanLine,
  Upload,
  X,
} from 'lucide-react'
import { api } from './api'
import { inspectPhoto } from './photoMeasurements'
import type { PhotoMeasurements } from './photoMeasurements'
import './VisualInspection.css'

type Layer = 'original' | 'grayscale' | 'edges' | 'evidence'
type SurfaceClass = 'def_front' | 'ok_front'
type ActivationMap = { width: number; height: number; values: number[]; target: SurfaceClass }
interface Prediction {
  predicted_class: SurfaceClass
  class_probabilities: Record<SurfaceClass, number>
  model?: { name: string; input_size: number }
  activation_map?: ActivationMap
}
interface Photo {
  file: File
  url: string
  width: number
  height: number
  reference: ReferencePhoto | null
  measurements: PhotoMeasurements
}

const references = [
  { file: 'casting-sample', name: 'Impeller A' },
  { file: 'casting-reference', name: 'Impeller B' },
] as const
type ReferencePhoto = (typeof references)[number]
const samplePath = (reference: ReferencePhoto) =>
  import.meta.env.BASE_URL + 'inspection/' + reference.file
const formats = ['image/jpeg', 'image/png', 'image/webp']
const classes: Record<SurfaceClass, string> = {
  def_front: 'Visible defect',
  ok_front: 'No obvious defect',
}
const percent = (value: number) => (value * 100).toFixed(1) + '%'
const layers = [
  { id: 'original', title: 'Original', Icon: ImageIcon },
  { id: 'grayscale', title: 'Grayscale', Icon: Contrast },
  { id: 'edges', title: 'Edges', Icon: ScanLine },
  { id: 'evidence', title: 'Class evidence', Icon: Layers3 },
] as const

async function decodePhoto(source: File | ReferencePhoto, signal: AbortSignal): Promise<Photo> {
  let file: File
  if (source instanceof File) {
    file = source
  } else {
    const response = await fetch(samplePath(source) + '.jpeg', { signal })
    if (!response.ok)
      throw new Error(
        'The reference photo could not be loaded. Try again or upload a casting photo.',
      )
    file = new File([await response.blob()], source.file + '.jpeg', { type: 'image/jpeg' })
  }
  if (!formats.includes(file.type) || file.size === 0 || file.size > 10 * 1024 * 1024)
    throw new Error('Choose a nonempty JPEG, PNG or WebP photo up to 10 MiB.')

  const url = URL.createObjectURL(file)
  try {
    const bitmap = new Image()
    bitmap.src = url
    await bitmap.decode()
    signal.throwIfAborted()
    const { naturalWidth: width, naturalHeight: height } = bitmap
    if (width * height > 16_000_000) throw new Error('Choose a photo with 16 megapixels or fewer.')
    const measurements = inspectPhoto(bitmap)
    if (!measurements) throw new Error('No visible pixels could be measured. Choose another photo.')
    return {
      file,
      url,
      width,
      height,
      reference: source instanceof File ? null : source,
      measurements,
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

async function recordedInspection(photo: Photo, signal: AbortSignal): Promise<Prediction> {
  if (!photo.reference)
    throw new Error('Recorded results are only available for the reference photo.')
  if (!globalThis.crypto?.subtle)
    throw new Error('Open this page over HTTPS or localhost to verify the recorded photograph.')
  const response = await fetch(samplePath(photo.reference) + '.result.json', { signal })
  if (!response.ok) throw new Error('The recorded inspection could not be loaded.')
  const record: { image_sha256: string; result: Prediction } = await response.json()
  const hash = await crypto.subtle.digest('SHA-256', await photo.file.arrayBuffer())
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  )
  if (record.image_sha256 !== hex)
    throw new Error('This recorded inspection belongs to a different photograph.')
  return record.result
}

function EvidenceOverlay({ map }: { map: ActivationMap }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const pixels = context.createImageData(map.width, map.height)
    map.values.forEach((value, index) => {
      const strength = Math.min(1, Math.max(0, value))
      pixels.data[index * 4] = 255
      pixels.data[index * 4 + 1] = Math.round(95 + 115 * strength)
      pixels.data[index * 4 + 2] = 38
      pixels.data[index * 4 + 3] = Math.round(210 * strength)
    })
    context.putImageData(pixels, 0, 0)
  }, [map])
  return (
    <canvas
      className="vi-overlay"
      ref={canvas}
      width={map.width}
      height={map.height}
      aria-hidden="true"
    />
  )
}

function ExposureProfile({ measurements }: { measurements: PhotoMeasurements }) {
  const { exposure, edgeFraction, edgeSamples, sampleWidth, sampleHeight } = measurements
  const maximum = Math.max(...exposure.bins)
  const metrics = [
    ['Mean luma', exposure.mean.toFixed(1)],
    ['Contrast (σ)', exposure.contrast.toFixed(1)],
    ['Near black', percent(exposure.darkFraction)],
    ['Near white', percent(exposure.brightFraction)],
    ['Strong edges', edgeFraction === null ? 'Unavailable' : percent(edgeFraction)],
  ]
  return (
    <section className="vi-panel vi-exposure" aria-labelledby="vi-exposure-title">
      <div className="vi-panel-title">
        <Activity size={18} aria-hidden="true" />
        <h2 id="vi-exposure-title">Exposure profile</h2>
      </div>
      <div
        className="vi-histogram"
        role="img"
        aria-label={
          'Luminance histogram. Pixel counts in 16 bins from dark to bright: ' +
          exposure.bins.join(', ')
        }
      >
        {exposure.bins.map((count, index) => (
          <i key={index} style={{ height: percent(count / maximum) }} />
        ))}
      </div>
      <div className="vi-axis" aria-hidden="true">
        <span>0</span>
        <span>Luma</span>
        <span>255</span>
      </div>
      <dl className="exposure-values vi-measures">
        {metrics.map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details className="vi-details">
        <summary>Measurement details</summary>
        <p>
          The browser sampled {exposure.samples.toLocaleString()} visible pixels at {sampleWidth} ×{' '}
          {sampleHeight} px, with at most 512 pixels on the longest side. Luma ranges from 0 to 255.
          Contrast is its standard deviation. Near black includes values up to 8, and near white
          begins at 247.
        </p>
        <p>
          Strong edges meet a Sobel gradient of at least 16 luma levels per sampled pixel. The
          calculation uses {edgeSamples.toLocaleString()} interior pixels whose 3 × 3 neighborhoods
          contain no fully transparent pixels. These gradients can also come from lighting or part
          geometry.
        </p>
        <p>
          For CNN scoring, the API follows the stored image orientation and composites transparency
          over white.
        </p>
      </details>
    </section>
  )
}

export default function VisualInspection({
  ready,
  offline,
}: {
  ready: boolean | undefined
  offline: boolean
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const viewerTitle = useRef<HTMLHeadingElement>(null)
  const request = useRef<AbortController | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [layer, setLayer] = useState<Layer>('original')
  const [loadingPhoto, setLoadingPhoto] = useState(true)
  const [running, setRunning] = useState(false)
  const [fileError, setFileError] = useState('')
  const [modelError, setModelError] = useState('')
  const [result, setResult] = useState<(Prediction & { source: 'live' | 'recorded' }) | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )

  const openPhoto = useCallback((source: File | ReferencePhoto = references[0]) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    void decodePhoto(source, controller.signal)
      .then(
        (next) => {
          if (controller.signal.aborted) {
            URL.revokeObjectURL(next.url)
            return
          }
          setPhoto(next)
          setLayer('original')
          setResult(null)
          setModelError('')
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setFileError(
              error instanceof Error && !(error instanceof DOMException)
                ? error.message
                : 'This file could not be decoded. Choose a JPEG, PNG or WebP photo.',
            )
          }
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPhoto(false)
      })
  }, [])

  useEffect(() => {
    openPhoto()
    return () => request.current?.abort()
  }, [openPhoto])

  function choosePhoto(source: File | ReferencePhoto) {
    setLoadingPhoto(true)
    setRunning(false)
    setFileError('')
    openPhoto(source)
  }

  function clearPhoto() {
    request.current?.abort()
    setPhoto(null)
    setResult(null)
    setLayer('original')
    setFileError('')
    setModelError('')
    setLoadingPhoto(false)
    setRunning(false)
  }

  const live = ready === true && !offline
  const canReadRecord = Boolean(photo?.reference && (offline || ready === false))

  async function inspect(recordOnly = !live) {
    if (!photo || loadingPhoto || running || (recordOnly ? !photo.reference : !live)) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const timeout = AbortSignal.timeout(30000)
    const signal = AbortSignal.any([controller.signal, timeout])
    setRunning(true)
    setModelError('')
    try {
      let prediction: Prediction
      if (!recordOnly) {
        const body = new FormData()
        body.append('file', photo.file)
        const response = await api<{ result: Prediction }>('/api/image/predict', {
          method: 'POST',
          body,
          signal,
        })
        prediction = response.result
      } else {
        prediction = await recordedInspection(photo, signal)
      }
      if (!controller.signal.aborted) {
        setResult({ ...prediction, source: recordOnly ? 'recorded' : 'live' })
        if (!prediction.activation_map)
          setLayer((current) => (current === 'evidence' ? 'original' : current))
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setModelError(
          timeout.aborted
            ? 'The inspection timed out. Try again.'
            : error instanceof Error
              ? error.message
              : 'The inspection could not be completed.',
        )
    } finally {
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  const activation = result?.activation_map
  const toggleEvidence = Boolean(activation && !(result?.source === 'recorded' && live))
  function showEvidence() {
    setLayer(layer === 'evidence' ? 'original' : 'evidence')
    viewerTitle.current?.focus({ preventScroll: true })
    viewerTitle.current?.scrollIntoView({ block: 'nearest' })
  }
  const hasEdges = Boolean(photo?.measurements.edgeUrl)
  const stageLabel = {
    original: 'Original photograph',
    grayscale: 'Grayscale photograph',
    edges: 'Sobel edge map',
    evidence: 'CNN class evidence overlay',
  }[layer]
  const submitText = canReadRecord
    ? 'View recorded result'
    : result
      ? 'Run live inspection'
      : 'Run image inspection'
  const evidenceText = layer === 'evidence' ? 'View original photograph' : 'View class evidence'
  const actionText = running ? 'Loading inspection…' : toggleEvidence ? evidenceText : submitText
  const ActionIcon = running ? LoaderCircle : toggleEvidence ? Layers3 : ScanLine
  const status = offline
    ? 'API offline'
    : ready === undefined
      ? 'Checking service'
      : ready
        ? 'Ready'
        : 'Model unavailable'
  return (
    <section className="vi-page" aria-labelledby="vi-title">
      <header className="vi-intro page-intro">
        <div>
          <h1 id="vi-title">Visual inspection</h1>
          <p>Inspect a casting surface, measure its edges and compare CNN scores.</p>
        </div>
        <button className="vi-upload" onClick={() => fileInput.current?.click()}>
          <Upload size={17} aria-hidden="true" /> Upload photo
        </button>
        <input
          ref={fileInput}
          className="sr-only"
          tabIndex={-1}
          type="file"
          accept={formats.join(',')}
          aria-label="Casting photograph"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) choosePhoto(file)
            event.target.value = ''
          }}
        />
      </header>
      <div className="vi-layout">
        <div className="vi-view-column">
          <section className="vi-viewer" aria-labelledby="vi-viewer-title">
            <div className="vi-view-header">
              <h2 id="vi-viewer-title" ref={viewerTitle} tabIndex={-1}>
                <FileImage size={19} aria-hidden="true" /> Image viewer
              </h2>
              <div className="vi-layers" role="group" aria-label="Image processing view">
                {layers
                  .filter(({ id }) => id !== 'evidence' || activation)
                  .map(({ id, title, Icon }) => (
                    <button
                      key={id}
                      aria-pressed={layer === id}
                      disabled={!photo || (id === 'edges' && !hasEdges)}
                      onClick={() => setLayer(id)}
                    >
                      <Icon size={15} aria-hidden="true" />
                      {title}
                    </button>
                  ))}
              </div>
            </div>
            <div
              className="vi-stage"
              aria-busy={loadingPhoto}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault()
                  setDragging(true)
                }
              }}
              onDragLeave={(event) => {
                if (
                  !(event.relatedTarget instanceof Node) ||
                  !event.currentTarget.contains(event.relatedTarget)
                )
                  setDragging(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                const file = event.dataTransfer.files[0]
                if (file) choosePhoto(file)
              }}
            >
              {photo ? (
                <div
                  className="vi-image"
                  style={{
                    aspectRatio: photo.width + ' / ' + photo.height,
                    width:
                      'min(100%, calc((var(--vi-stage-height) - 2 * var(--vi-inset)) * ' +
                      photo.width / photo.height +
                      '))',
                  }}
                >
                  <img
                    className={layer === 'grayscale' ? 'vi-grayscale' : ''}
                    alt={stageLabel + ' of ' + (photo.reference?.name ?? photo.file.name)}
                    src={
                      layer === 'edges' && photo.measurements.edgeUrl
                        ? photo.measurements.edgeUrl
                        : photo.url
                    }
                  />
                  {layer === 'evidence' && activation && <EvidenceOverlay map={activation} />}
                </div>
              ) : loadingPhoto ? (
                <span className="vi-loading" role="status">
                  <LoaderCircle size={20} className="vi-spin" aria-hidden="true" /> Opening
                  photograph…
                </span>
              ) : (
                <div className="vi-empty">
                  <FileImage size={29} aria-hidden="true" />
                  <strong>Drop a casting photo here</strong>
                </div>
              )}
              {dragging && <span className="vi-drop-mask">Drop to open photograph</span>}
              {loadingPhoto && photo && (
                <span className="vi-opening" role="status">
                  Opening photograph…
                </span>
              )}
            </div>
            {photo && (
              <>
                <div className="vi-meta">
                  <div className="vi-file">
                    <span>{photo.reference ? 'Reference photograph' : 'Uploaded photograph'}</span>
                    <strong>{photo.reference?.name ?? photo.file.name}</strong>
                  </div>
                  <div className="vi-file-info">
                    <span>
                      {photo.width.toLocaleString()} × {photo.height.toLocaleString()} px
                    </span>
                    <span>
                      {(photo.file.size / 1024).toLocaleString(undefined, {
                        maximumFractionDigits: 1,
                      })}{' '}
                      KiB
                    </span>
                  </div>
                  <button
                    className="vi-remove"
                    aria-label="Remove photo"
                    title="Remove photo"
                    onClick={clearPhoto}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>
                {layer === 'edges' && (
                  <p className="vi-layer-note">
                    Brighter lines mark stronger changes in luma. The CNN always receives the
                    original photograph.
                  </p>
                )}
                {layer === 'evidence' && activation && (
                  <p className="vi-layer-note">
                    <i className="vi-heat-key" aria-hidden="true" /> Brighter overlays show stronger
                    relative support for “{classes[activation.target]}”. The CNN generates this map
                    on a {activation.width} × {activation.height} grid.
                  </p>
                )}
              </>
            )}
          </section>
          {fileError && (
            <p role="alert" className="vi-error">
              {fileError}
            </p>
          )}
          <p className="vi-source">JPEG, PNG or WebP · Up to 10 MiB and 16 MP</p>
          <section className="vi-reference-strip" aria-labelledby="vi-reference-title">
            <div className="vi-reference-head">
              <h2 id="vi-reference-title">Reference photographs</h2>
              <a
                href={import.meta.env.BASE_URL + 'inspection/CREDITS.txt'}
                target="_blank"
                rel="noreferrer"
              >
                Ravirajsinh Dabhi · CC BY-NC-ND 4.0 <ArrowUpRight size={13} aria-hidden="true" />
              </a>
            </div>
            <div className="vi-thumbnails" role="group" aria-label="Choose a reference photograph">
              {references.map((item) => (
                <button
                  key={item.file}
                  aria-pressed={photo?.reference === item}
                  onClick={() => {
                    if (photo?.reference !== item || loadingPhoto) choosePhoto(item)
                  }}
                >
                  <img src={samplePath(item) + '.jpeg'} alt="" width={49} height={49} />
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
        <div className="vi-instruments">
          <section className="vi-panel vi-classifier" aria-labelledby="vi-classifier-title">
            <div className="vi-panel-title">
              <Cpu size={18} aria-hidden="true" />
              <h2 id="vi-classifier-title">Surface classification</h2>
            </div>
            <div className="vi-state">
              <i data-ready={ready === true && !offline} aria-hidden="true" />
              {status}
            </div>
            <div aria-live="polite" aria-atomic="true">
              {result ? (
                <div className="vi-result">
                  <p className="vi-origin">
                    {result.source === 'recorded' ? 'Recorded inspection' : 'Live inspection'}
                  </p>
                  <h3>
                    {result.predicted_class === 'def_front'
                      ? 'Visible defect indicated'
                      : 'No obvious surface defect'}
                  </h3>
                  <dl>
                    {(Object.keys(classes) as SurfaceClass[]).map((key) => (
                      <div
                        key={key}
                        className="vi-score"
                        data-winner={key === result.predicted_class}
                      >
                        <dt>{classes[key]}</dt>
                        <dd>
                          {percent(result.class_probabilities[key])}
                          <span className="vi-score-track" aria-hidden="true">
                            <i style={{ width: percent(result.class_probabilities[key]) }} />
                          </span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {result.model && (
                    <p className="vi-model-name">
                      {result.model.name} · {result.model.input_size} × {result.model.input_size} px
                    </p>
                  )}
                  <p className="vi-scope">
                    These scores describe visible appearance. Internal flaws require separate
                    inspection.
                  </p>
                </div>
              ) : (
                <p className="vi-model-copy">
                  {canReadRecord
                    ? 'Explore the saved CNN scores and class evidence for this reference photograph.'
                    : offline
                      ? 'Start the local API to run the CNN. Image processing stays available in this browser.'
                      : ready === false
                        ? 'The vision model is unavailable. Image processing stays available in this browser.'
                        : 'The CNN compares two surface classes on front-view casting photographs.'}
                </p>
              )}
            </div>
            <button
              className="primary-button vi-run"
              disabled={
                !photo || loadingPhoto || running || (!toggleEvidence && !live && !canReadRecord)
              }
              onClick={toggleEvidence ? showEvidence : () => void inspect()}
            >
              <ActionIcon
                className={running ? 'vi-spin' : undefined}
                size={16}
                aria-hidden="true"
              />
              {actionText}
            </button>
            {modelError && (
              <>
                <p role="alert" className="vi-error">
                  {modelError}
                </p>
                {live && photo?.reference && (
                  <button className="vi-record-link" onClick={() => void inspect(true)}>
                    View recorded result
                  </button>
                )}
              </>
            )}
            {!result && live && (
              <p className="vi-privacy">
                Running the CNN sends the original photo to the local API. Capture a still,
                front-facing view of the casting.
              </p>
            )}
          </section>
          {photo && <ExposureProfile measurements={photo.measurements} />}
        </div>
      </div>
    </section>
  )
}
