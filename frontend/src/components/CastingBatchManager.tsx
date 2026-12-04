
import { useState } from 'react'
import QRCode from 'qrcode'

type QualityPrediction = {
  target?: string
  probability: number
  state: string
  threshold: number
  decision?: string
}

type PredictionResponse = {
  input?: {
    Alloy?: string
    Pour_Temp?: number
    Mold_Moisture?: number
    Cooling_Time?: number
    Riser?: number
  }
  quality_predictions?: {
    Defect?: QualityPrediction
    Porosity?: QualityPrediction
    Scrap?: QualityPrediction
  }
  anomaly?: {
    status: string
    score: number
  }
  decision_note?: string
  engineering_reviews?: Record<string, unknown>
  error?: string
}

type BatchRecord = {
  id: string
  alloy: string
  pourTemp: number
  moisture: number
  coolingTime: number
  riserRatio: number
  status: 'Pending' | 'Analyzed' | 'Failed'
  date: string
  prediction?: PredictionResponse
}

const API_BASE = 'http://127.0.0.1:8000'

const formatProbability = (value?: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? `${(value * 100).toFixed(2)}%`
    : '—'

export default function CastingBatchManager() {
  const [alloy, setAlloy] = useState('A356')
  const [pourTemp, setPourTemp] = useState(710)
  const [moisture, setMoisture] = useState(3)
  const [coolingTime, setCoolingTime] = useState(350)
  const [riserRatio, setRiserRatio] = useState(1.25)
  const [quantity, setQuantity] = useState(5)

  const [records, setRecords] = useState<BatchRecord[]>([])
  const [qrImage, setQrImage] = useState('')
  const [selected, setSelected] = useState<BatchRecord | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('Create a batch to begin.')

  const createBatch = async () => {
    const count = Math.floor(quantity)

    if (!Number.isInteger(count) || count < 1 || count > 100) {
      setMessage('Enter a batch quantity between 1 and 100.')
      return
    }

    if (
      !alloy.trim() ||
      !Number.isFinite(pourTemp) ||
      !Number.isFinite(moisture) ||
      !Number.isFinite(coolingTime) ||
      !Number.isFinite(riserRatio) ||
      pourTemp <= 0 ||
      moisture < 0 ||
      coolingTime <= 0 ||
      riserRatio <= 0
    ) {
      setMessage('Please enter valid process parameters.')
      return
    }

    setLoading(true)
    setQrImage('')
    setSelected(null)
    setMessage('Submitting batch records to CastingIQ backend...')

    const now = new Date()

    const pendingRecords: BatchRecord[] = Array.from(
      { length: count },
      (_, index) => ({
        id: `CIQ-${now.getTime()}-${index + 1}`,
        alloy,
        pourTemp,
        moisture,
        coolingTime,
        riserRatio,
        status: 'Pending',
        date: now.toISOString()
      })
    )

    setRecords(previous => [...pendingRecords, ...previous])

    const analyzedRecords = await Promise.all(
      pendingRecords.map(async record => {
        try {
          const response = await fetch(`${API_BASE}/api/analyze`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              Alloy: record.alloy,
              Pour_Temp: record.pourTemp,
              Mold_Moisture: record.moisture,
              Cooling_Time: record.coolingTime,
              Riser: record.riserRatio
            })
          })

          const data: unknown = await response.json()

          if (!response.ok) {
            const detail =
              typeof data === 'object' &&
              data !== null &&
              'detail' in data &&
              typeof data.detail === 'string'
                ? data.detail
                : `Backend error ${response.status}`

            throw new Error(detail)
          }

          return {
            ...record,
            status: 'Analyzed' as const,
            prediction: data as PredictionResponse
          }
        } catch (error) {
          return {
            ...record,
            status: 'Failed' as const,
            prediction: {
              error:
                error instanceof Error
                  ? error.message
                  : 'Analysis failed'
            }
          }
        }
      })
    )

    setRecords(previous =>
      previous.map(record =>
        analyzedRecords.find(item => item.id === record.id) ?? record
      )
    )

    const successCount = analyzedRecords.filter(
      record => record.status === 'Analyzed'
    ).length

    const failedCount = count - successCount

    setMessage(
      `${successCount} of ${count} records analyzed successfully. ${failedCount} failed.`
    )

    setLoading(false)
  }

  const generateQR = async (record: BatchRecord) => {
    try {
      const payload = JSON.stringify({
        application: 'CastingIQ',
        batch: record.id,
        alloy: record.alloy,
        process: {
          pourTemp: record.pourTemp,
          moisture: record.moisture,
          coolingTime: record.coolingTime,
          riserRatio: record.riserRatio
        },
        status: record.status,
        prediction: record.prediction,
        date: record.date
      })

      const image = await QRCode.toDataURL(payload, {
        width: 240,
        margin: 2
      })

      setSelected(record)
      setQrImage(image)
      setMessage(`QR code generated for ${record.id}`)
    } catch {
      setMessage('Could not generate QR code.')
    }
  }

  const exportCSV = () => {
    if (!records.length) {
      setMessage('Create a batch before exporting.')
      return
    }

    const headers = [
      'Batch ID',
      'Alloy',
      'Pour Temperature',
      'Mold Moisture',
      'Cooling Time',
      'Riser Ratio',
      'API Status',
      'Defect Probability',
      'Defect State',
      'Porosity Probability',
      'Porosity State',
      'Scrap Probability',
      'Scrap State',
      'Anomaly Status',
      'Anomaly Score',
      'Date'
    ]

    const rows = records.map(record => {
      const predictions = record.prediction?.quality_predictions

      return [
        record.id,
        record.alloy,
        record.pourTemp,
        record.moisture,
        record.coolingTime,
        record.riserRatio,
        record.status,
        predictions?.Defect?.probability ?? '',
        predictions?.Defect?.state ?? '',
        predictions?.Porosity?.probability ?? '',
        predictions?.Porosity?.state ?? '',
        predictions?.Scrap?.probability ?? '',
        predictions?.Scrap?.state ?? '',
        record.prediction?.anomaly?.status ?? '',
        record.prediction?.anomaly?.score ?? '',
        record.date
      ]
    })

    const csv = [headers, ...rows]
      .map(row =>
        row
          .map(value => `"${String(value ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n')

    const blob = new Blob([csv], {
      type: 'text/csv;charset=utf-8;'
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'castingi-batch-records.csv'
    link.click()

    URL.revokeObjectURL(url)
    setMessage('Batch CSV exported.')
  }

  const successfulRecords = records.filter(
    record => record.status === 'Analyzed'
  )

  const failedCount = records.filter(
    record => record.status === 'Failed'
  ).length

  const defectValues = successfulRecords
    .map(record => record.prediction?.quality_predictions?.Defect?.probability)
    .filter((value): value is number =>
      typeof value === 'number' && Number.isFinite(value)
    )

  const averageDefectProbability = defectValues.length
    ? defectValues.reduce((sum, value) => sum + value, 0) /
      defectValues.length
    : null

  return (
    <section className="casting-batch-panel">
      <div className="page-heading">
        <div>
          <span className="eyebrow">BATCH TRACEABILITY</span>
          <h2>Batch Simulation Manager</h2>
          <p>
            Submit multiple casting records to the CastingIQ backend,
            inspect actual model predictions and generate QR identifiers.
          </p>
        </div>
      </div>

      <div className="casting-batch-form">
        <label>
          Alloy
          <select
            value={alloy}
            onChange={event => setAlloy(event.target.value)}
            disabled={loading}
          >
            <option>A356</option>
            <option>LM6</option>
            <option>AlSi10Mg</option>
            <option>A319</option>
            <option>A380</option>
            <option>AZ91D</option>
            <option>Gray Cast Iron</option>
            <option>Ductile Iron</option>
            <option>Cast Steel</option>
            <option>Bronze</option>
          </select>
        </label>

        <label>
          Pouring temperature (°C)
          <input
            type="number"
            value={pourTemp}
            onChange={event => setPourTemp(Number(event.target.value))}
            disabled={loading}
          />
        </label>

        <label>
          Mold moisture (%)
          <input
            type="number"
            step="0.1"
            value={moisture}
            onChange={event => setMoisture(Number(event.target.value))}
            disabled={loading}
          />
        </label>

        <label>
          Cooling time (seconds)
          <input
            type="number"
            value={coolingTime}
            onChange={event => setCoolingTime(Number(event.target.value))}
            disabled={loading}
          />
        </label>

        <label>
          Riser ratio
          <input
            type="number"
            step="0.05"
            value={riserRatio}
            onChange={event => setRiserRatio(Number(event.target.value))}
            disabled={loading}
          />
        </label>

        <label>
          Number of castings
          <input
            type="number"
            min="1"
            max="100"
            value={quantity}
            onChange={event => setQuantity(Number(event.target.value))}
            disabled={loading}
          />
        </label>

        <button
          className="primary-button"
          type="button"
          onClick={createBatch}
          disabled={loading}
        >
          {loading ? 'Analyzing batch...' : 'Generate batch'}
        </button>

        <button
          className="secondary-button"
          type="button"
          onClick={exportCSV}
          disabled={loading || records.length === 0}
        >
          Export CSV
        </button>
      </div>

      <p className="casting-3d-note">{message}</p>

      <div className="casting-batch-summary">
        <div>
          <span>Total records</span>
          <strong>{records.length}</strong>
        </div>

        <div>
          <span>Successfully analyzed</span>
          <strong>{successfulRecords.length}</strong>
        </div>

        <div>
          <span>Failed requests</span>
          <strong>{failedCount}</strong>
        </div>

        <div>
          <span>Average defect probability</span>
          <strong>
            {averageDefectProbability === null
              ? '—'
              : `${(averageDefectProbability * 100).toFixed(2)}%`}
          </strong>
        </div>
      </div>

      <div className="casting-batch-table-wrap">
        <table className="casting-batch-table">
          <thead>
            <tr>
              <th>Batch ID</th>
              <th>Alloy</th>
              <th>Defect</th>
              <th>Porosity</th>
              <th>Scrap</th>
              <th>Anomaly</th>
              <th>API Status</th>
              <th>Traceability</th>
            </tr>
          </thead>

          <tbody>
            {records.map(record => {
              const predictions = record.prediction?.quality_predictions

              return (
                <tr key={record.id}>
                  <td>{record.id}</td>
                  <td>{record.alloy}</td>

                  <td>
                    {formatProbability(predictions?.Defect?.probability)}
                    <small>{predictions?.Defect?.state ?? '—'}</small>
                  </td>

                  <td>
                    {formatProbability(predictions?.Porosity?.probability)}
                    <small>{predictions?.Porosity?.state ?? '—'}</small>
                  </td>

                  <td>
                    {formatProbability(predictions?.Scrap?.probability)}
                    <small>{predictions?.Scrap?.state ?? '—'}</small>
                  </td>

                  <td>
                    {record.prediction?.anomaly?.status ?? '—'}
                  </td>

                  <td>{record.status}</td>

                  <td>
                    <button
                      type="button"
                      onClick={() => generateQR(record)}
                      disabled={record.status !== 'Analyzed'}
                    >
                      Generate QR
                    </button>
                  </td>
                </tr>
              )
            })}

            {!records.length && (
              <tr>
                <td colSpan={8}>No batch records created yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selected && qrImage && (
        <div className="casting-qr-card">
          <h3>Batch traceability QR</h3>
          <p>{selected.id}</p>

          <img
            src={qrImage}
            alt={`QR code for ${selected.id}`}
          />

          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              const link = document.createElement('a')
              link.href = qrImage
              link.download = `${selected.id}-QR.png`
              link.click()
            }}
          >
            Download QR image
          </button>
        </div>
      )}

      <p className="casting-3d-note">
        Probabilities, thresholds and states are returned by the trained
        CastingIQ backend models. Anomaly status is returned by the backend
        anomaly detector. These are decision-support signals, not proof of
        defects or automatic rejection criteria. Yield is not included because
        the current analysis endpoint does not return a yield prediction.
        Records are currently held in frontend memory and are not persisted
        by this component.
      </p>
    </section>
  )
}
