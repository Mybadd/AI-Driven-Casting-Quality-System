import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api } from './api'
import './ProcessWorkspace.css'

export type ProcessView =
  'analysis' | 'results' | 'engineering' | 'scenarios' | 'optimizer' | 'history'
type Props = { view: ProcessView; navigate: (view: ProcessView) => void; onSaved?: () => void }
type Batch = {
  Alloy: string
  Pour_Temp: number
  Mold_Moisture: number
  Cooling_Time: number
  Riser: number
}
type NumericKey = Exclude<keyof Batch, 'Alloy'>
type Draft = Record<keyof Batch, string>
const targets = ['Defect', 'Porosity', 'Scrap'] as const
type Target = (typeof targets)[number]
type Estimate = { probability: number; threshold: number; state: string; decision: string }
type Factor = {
  factor: string
  importance: number
  contribution?: number
  interpretation: string
  review: string
}
type Review = { scope?: string; model?: string; base_log_odds?: number; factors: Factor[] }
type Analysis = {
  input: Batch
  quality_predictions: Partial<Record<Target, Estimate>>
  anomaly?: { status: string; score: number }
  engineering_reviews?: Partial<Record<Target, Review>>
  model_provenance?: {
    models: Partial<Record<Target, { model: string; sha256: string; threshold: number }>>
    anomaly: { model: string; sha256: string }
    review_margin: number
  }
}
type SavedRun = { id: number; created_at: string; input: Batch; result: Analysis }
type ScenarioSet = {
  baseline_probability: number
  scenarios_evaluated: number
  top_scenarios: { scenario: Batch; predicted_probability: number; probability_change: number }[]
}
type Optimization = {
  baseline: { defect_probability: number }
  historical_candidates_evaluated: number
  recommendations: {
    strategy: string
    description: string
    parameters: Batch
    risk_reduction: number
    defect_probability: number
  }[]
}
const sample: Batch = {
  Alloy: 'Al-Si',
  Pour_Temp: 719,
  Mold_Moisture: 2.5,
  Cooling_Time: 357,
  Riser: 1.3,
}
const fields: {
  key: NumericKey
  label: string
  min: number
  max: number
  step: number
  unit?: string
}[] = [
  { key: 'Pour_Temp', label: 'Pour temperature', min: 680, max: 740, step: 1, unit: '°C' },
  { key: 'Mold_Moisture', label: 'Mold moisture', min: 2.2, max: 4.0, step: 0.1 },
  { key: 'Cooling_Time', label: 'Cooling time', min: 250, max: 450, step: 1 },
  { key: 'Riser', label: 'Riser setting', min: 1.05, max: 1.55, step: 0.01 },
]
const headings: Record<ProcessView, [string, string]> = {
  analysis: ['New analysis', 'Set the casting conditions to estimate quality risk.'],
  results: ['Quality results', 'Review each estimate against its operating threshold.'],
  engineering: ['Engineering review', 'Trace model signals back to the casting process.'],
  scenarios: ['What-if explorer', 'Compare process settings against a fixed baseline.'],
  optimizer: [
    'Defect optimizer',
    'Find historical settings with a lower model-estimated defect risk.',
  ],
  history: ['Analysis history', 'Reopen a saved batch and continue its investigation.'],
}
const percent = (value: number) => (value * 100).toFixed(1) + '%'
const points = (change: number) => (change > 0 ? '+' : '') + (change * 100).toFixed(1) + ' pp'
const errorText = (err: unknown) =>
  err instanceof Error ? err.message : 'The request could not be completed.'
function post(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}
function draftOf(batch: Batch): Draft {
  return {
    Alloy: batch.Alloy,
    Pour_Temp: String(batch.Pour_Temp),
    Mold_Moisture: String(batch.Mold_Moisture),
    Cooling_Time: String(batch.Cooling_Time),
    Riser: String(batch.Riser),
  }
}
function Action({
  children,
  onClick,
  primary = false,
  disabled = false,
  submit = false,
}: {
  children: ReactNode
  onClick?: () => void
  primary?: boolean
  disabled?: boolean
  submit?: boolean
}) {
  return (
    <button
      type={submit ? 'submit' : 'button'}
      className={'pw-button' + (primary ? ' pw-primary' : '')}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
function Failure({ message }: { message: string }) {
  return message ? (
    <p className="pw-error" role="alert">
      {message}
    </p>
  ) : null
}
function BatchStrip({ batch, title = 'Baseline settings' }: { batch: Batch; title?: string }) {
  return (
    <section className="pw-batch" aria-label={title}>
      <div className="pw-batch-title">
        {title}
        <strong>{batch.Alloy}</strong>
      </div>
      <dl>
        {fields.map((f) => (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>
              {batch[f.key]} {f.unit}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
function ProcessProfile({ draft }: { draft: Draft }) {
  return (
    <aside className="pw-profile">
      <h2>Process profile</h2>
      <p>Current settings within the observed dataset ranges.</p>
      {fields.map((f) => {
        const value = Number(draft[f.key])
        const valid =
          draft[f.key] !== '' && Number.isFinite(value) && value >= f.min && value <= f.max
        return (
          <div className="pw-profile-row" key={f.key}>
            <div>
              <span>{f.label}</span>
              <strong>
                {draft[f.key] || '—'} {f.unit}
              </strong>
            </div>
            <div className="pw-ruler" aria-hidden="true">
              {valid && (
                <i
                  style={{
                    transform: 'translateX(' + percent((value - f.min) / (f.max - f.min)) + ')',
                  }}
                />
              )}
            </div>
            <div className="pw-scale">
              <span>{f.min}</span>
              <span>{f.max}</span>
            </div>
          </div>
        )
      })}
    </aside>
  )
}
function Estimates({ analysis, navigate }: { analysis: Analysis; navigate: Props['navigate'] }) {
  return (
    <>
      <BatchStrip batch={analysis.input} title="Analyzed settings" />
      <section className="pw-panel pw-estimates">
        <h2>Quality estimates</h2>
        {targets.map((target) => {
          const p = analysis.quality_predictions[target]
          if (!p) return null
          return (
            <article className="pw-estimate" key={target}>
              <div className="pw-estimate-title">
                <h3>{target}</h3>
                <span className={'pw-pill pw-' + p.state.toLowerCase()}>{p.state}</span>
              </div>
              <div className="pw-meter-wrap">
                <div className="pw-meter" aria-hidden="true">
                  <i className="pw-review-zone" style={{ left: percent(p.threshold - 0.1) }} />
                  <i className="pw-cutoff" style={{ left: percent(p.threshold) }} />
                  <i className="pw-needle" style={{ left: percent(p.probability) }} />
                </div>
                <small>Cutoff {percent(p.threshold)}</small>
              </div>
              <strong className="pw-prob">{percent(p.probability)}</strong>
            </article>
          )
        })}
        <p className="pw-note">
          The shaded band marks the 10 percentage points on either side of each cutoff that trigger
          engineering review.
        </p>
      </section>
      {analysis.anomaly && (
        <div className="pw-callout">
          <div>
            <h3>Process pattern</h3>
            <p>Isolation Forest score {analysis.anomaly.score.toFixed(4)}</p>
          </div>
          <span
            className={
              'pw-pill ' + (analysis.anomaly.status === 'Normal' ? 'pw-low-risk' : 'pw-high-risk')
            }
          >
            {analysis.anomaly.status}
          </span>
        </div>
      )}
      <div className="pw-actions">
        <Action primary onClick={() => navigate('engineering')}>
          Inspect model factors
        </Action>
        <Action onClick={() => navigate('scenarios')}>Compare settings</Action>
      </div>
      {analysis.model_provenance && (
        <details className="pw-details">
          <summary>Model versions used for this run</summary>
          <div className="pw-scroll">
            <table>
              <thead>
                <tr>
                  <th>Outcome</th>
                  <th>Model</th>
                  <th>SHA-256 prefix</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries({
                  ...analysis.model_provenance.models,
                  'Process pattern': analysis.model_provenance.anomaly,
                }).map(([target, model]) => (
                  <tr key={target}>
                    <td>{target}</td>
                    <td>{model.model}</td>
                    <td>
                      <code title={model.sha256}>{model.sha256.slice(0, 12)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <details className="pw-details">
        <summary>Technical response</summary>
        <pre>{JSON.stringify(analysis, null, 2)}</pre>
      </details>
    </>
  )
}
function TargetPicker({ target, change }: { target: Target; change: (t: Target) => void }) {
  return (
    <div className="pw-switch" role="group" aria-label="Quality outcome">
      {targets.map((t) => (
        <button key={t} type="button" aria-pressed={t === target} onClick={() => change(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}
function Engineering({ analysis }: { analysis: Analysis }) {
  const [target, setTarget] = useState<Target>('Defect')
  const review = analysis.engineering_reviews?.[target]
  const local = review?.scope === 'batch'
  const max = Math.max(
    0.000001,
    ...(review?.factors ?? []).map((f) => Math.abs(f.contribution ?? f.importance)),
  )
  return (
    <>
      <BatchStrip batch={analysis.input} title="Analyzed settings" />
      <section className="pw-panel">
        <div className="pw-panel-head">
          <h2>Model factors</h2>
          <TargetPicker target={target} change={setTarget} />
        </div>
        {review?.factors?.length ? (
          <>
            <p className="pw-note">
              {local
                ? 'Signed log-odds contributions show how each input moves this batch’s score above or below the model reference.'
                : 'These global importance values summarize average model influence across the evaluation data.'}
            </p>
            {review.model && (
              <p className="pw-model">
                {review.model}
                {typeof review.base_log_odds === 'number' &&
                  ' / Reference log-odds ' + review.base_log_odds.toFixed(3)}
              </p>
            )}
            <div className="pw-factors">
              {review.factors.map((f) => {
                const v = local ? (f.contribution ?? 0) : f.importance
                return (
                  <details className="pw-factor" key={f.factor}>
                    <summary>
                      <strong>{f.factor}</strong>
                      <span
                        className={'pw-factor-axis' + (local ? ' pw-diverging' : '')}
                        aria-hidden="true"
                      >
                        <i
                          className={v < 0 ? 'pw-negative' : ''}
                          style={{ width: percent((Math.abs(v) / max) * (local ? 0.5 : 1)) }}
                        />
                      </span>
                      <span className="pw-factor-number">
                        {local && v > 0 ? '+' : ''}
                        {v.toFixed(3)}
                      </span>
                    </summary>
                    <p>{f.interpretation}</p>
                    <p>
                      <strong>Suggested check</strong> {f.review}
                    </p>
                  </details>
                )
              })}
            </div>
            <p className="pw-note">
              Open a factor for its engineering interpretation and suggested check.
            </p>
          </>
        ) : (
          <p>No engineering review was stored for this outcome.</p>
        )}
      </section>
    </>
  )
}
function Scenarios({ batch, apply }: { batch: Batch; apply: (b: Batch) => void }) {
  const [target, setTarget] = useState<Target>('Defect')
  const [temps, setTemps] = useState('700, 710, 720')
  const [moistures, setMoistures] = useState('2.8, 3.0, 3.2')
  const [answer, setAnswer] = useState<ScenarioSet | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function parseGrid(raw: string, idx: number) {
    const { label, min, max } = fields[idx]
    const tokens = raw.split(',').map((v) => v.trim())
    const values = [...new Set(tokens.map(Number))]
    if (
      tokens.includes('') ||
      values.length > 8 ||
      values.some((v) => !Number.isFinite(v) || v < min || v > max)
    ) {
      throw new Error(
        'Enter 1 to 8 ' +
          label.toLowerCase() +
          ' values between ' +
          min +
          ' and ' +
          max +
          ', separated by commas.',
      )
    }
    return values
  }
  async function run(event: FormEvent) {
    event.preventDefault()
    setAnswer(null)
    setError('')
    setBusy(true)
    try {
      const parameter_grid = {
        Pour_Temp: parseGrid(temps, 0),
        Mold_Moisture: parseGrid(moistures, 1),
      }
      setAnswer(
        await api<ScenarioSet>(
          '/api/scenarios',
          post({ target, base_input: batch, parameter_grid, top_n: 5 }),
        ),
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  function edit(change: () => void) {
    change()
    setError('')
    setAnswer(null)
  }
  return (
    <>
      <BatchStrip batch={batch} />
      <form className="pw-panel" onSubmit={run}>
        <fieldset disabled={busy}>
          <legend className="pw-form-title">Comparison grid</legend>
          <TargetPicker target={target} change={(t) => edit(() => setTarget(t))} />
          <div className="pw-field-grid">
            <label>
              Pour temperatures (°C)
              <input
                required
                value={temps}
                onChange={(e) => edit(() => setTemps(e.target.value))}
              />
              <small>680 to 740 °C, comma-separated</small>
            </label>
            <label>
              Mold moisture levels
              <input
                required
                value={moistures}
                onChange={(e) => edit(() => setMoistures(e.target.value))}
              />
              <small>2.2 to 4.0, comma-separated</small>
            </label>
          </div>
        </fieldset>
        <Failure message={error} />
        <Action primary submit disabled={busy}>
          {busy ? 'Comparing settings…' : 'Compare scenarios'}
        </Action>
      </form>
      {answer && (
        <section className="pw-panel">
          <h2>Ranked scenarios</h2>
          <p className="pw-note">
            {answer.scenarios_evaluated} combinations tested against a{' '}
            {percent(answer.baseline_probability)} baseline for {target.toLowerCase()}. Changes are
            in percentage points.
          </p>
          <div className="pw-scroll">
            <table>
              <thead>
                <tr>
                  <th>Pour temp.</th>
                  <th>Moisture</th>
                  <th>Estimate</th>
                  <th>Change</th>
                  <th>
                    <span className="pw-sr">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {answer.top_scenarios.map((s) => (
                  <tr key={s.scenario.Pour_Temp + '/' + s.scenario.Mold_Moisture}>
                    <td>{s.scenario.Pour_Temp} °C</td>
                    <td>{s.scenario.Mold_Moisture}</td>
                    <td>{percent(s.predicted_probability)}</td>
                    <td className={s.probability_change < 0 ? 'pw-improved' : ''}>
                      {points(s.probability_change)}
                    </td>
                    <td>
                      <Action onClick={() => apply(s.scenario)}>Use settings</Action>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}
function Optimizer({ batch, apply }: { batch: Batch; apply: (b: Batch) => void }) {
  const [answer, setAnswer] = useState<Optimization | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function search() {
    setBusy(true)
    setError('')
    setAnswer(null)
    try {
      setAnswer(await api<Optimization>('/api/optimization/defect', post(batch)))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <BatchStrip batch={batch} />
      <section className="pw-panel">
        <h2>Search historical settings</h2>
        <p className="pw-note">
          Compare this batch with observed defect-free {batch.Alloy} settings. Candidates are ranked
          by predicted defect risk and the size of the process adjustment.
        </p>
        <Action primary onClick={() => void search()} disabled={busy}>
          {busy ? 'Scoring candidates…' : 'Find alternatives'}
        </Action>
        <Failure message={error} />
      </section>
      {answer && (
        <section className="pw-panel">
          <h2>Candidate settings</h2>
          <p className="pw-note">
            {answer.historical_candidates_evaluated.toLocaleString()} historical candidates scored
            against a {percent(answer.baseline.defect_probability)} baseline.
          </p>
          {!answer.recommendations.length && (
            <p>No candidate reduced the estimated defect risk for this baseline.</p>
          )}
          {answer.recommendations.map((r) => (
            <article className="pw-option" key={r.strategy}>
              <div className="pw-option-head">
                <h3>{r.description}</h3>
                <strong>{percent(r.defect_probability)}</strong>
              </div>
              <dl className="pw-settings-list">
                {fields.map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {r.parameters[f.key]} {f.unit}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="pw-option-foot">
                <span className="pw-improved">
                  {(r.risk_reduction * 100).toFixed(1)} pp below baseline
                </span>
                <Action onClick={() => apply(r.parameters)}>Use settings</Action>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  )
}
const pageSize = 10
function History({
  reopen,
  navigate,
}: {
  reopen: (r: SavedRun) => void
  navigate: Props['navigate']
}) {
  const [offset, setOffset] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [list, setList] = useState<{ items: SavedRun[]; total: number } | null>(null)
  const [error, setError] = useState('')
  function loadPage(nextOffset: number) {
    setList(null)
    setError('')
    setOffset(nextOffset)
    setRefresh((n) => n + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    api<{ items: SavedRun[]; total: number }>(
      '/api/history?limit=' + pageSize + '&offset=' + offset,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setList(data)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(errorText(err))
      })
    return () => controller.abort()
  }, [offset, refresh])
  return (
    <section className="pw-panel">
      <div className="pw-panel-head">
        <h2>Saved runs{list ? ' (' + list.total + ')' : ''}</h2>
        <Action onClick={() => loadPage(offset)}>Refresh</Action>
      </div>
      <Failure message={error} />
      {!list && !error && <p role="status">Loading analysis history…</p>}
      {list && !list.items.length && (
        <div className="pw-empty">
          <h3>No saved runs on this page</h3>
          <p>Completed analyses appear here with the settings and scores used at the time.</p>
          <Action primary onClick={() => navigate('analysis')}>
            Start an analysis
          </Action>
        </div>
      )}
      {list && list.items.length > 0 && (
        <div className="pw-scroll">
          <table>
            <thead>
              <tr>
                <th>Run</th>
                <th>Alloy</th>
                <th>Pour temp.</th>
                <th>Saved</th>
                <th>Defect score</th>
                <th>
                  <span className="pw-sr">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((r) => (
                <tr key={r.id}>
                  <td>#{r.id}</td>
                  <td>{r.input?.Alloy ?? '—'}</td>
                  <td>{r.input?.Pour_Temp != null ? r.input.Pour_Temp + ' °C' : '—'}</td>
                  <td>
                    <time dateTime={r.created_at}>
                      {new Date(r.created_at).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </time>
                  </td>
                  <td>
                    {typeof r.result?.quality_predictions?.Defect?.probability === 'number'
                      ? percent(r.result.quality_predictions.Defect.probability)
                      : '—'}
                  </td>
                  <td>
                    <Action
                      onClick={() => reopen(r)}
                      disabled={
                        !r.result?.quality_predictions ||
                        !r.input?.Alloy ||
                        fields.some((f) => !Number.isFinite(r.input[f.key]))
                      }
                    >
                      Open run
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list && (offset > 0 || list.total > pageSize) && (
        <div className="pw-pagination">
          <Action disabled={!offset} onClick={() => loadPage(offset - pageSize)}>
            Previous
          </Action>
          <span>
            Page {offset / pageSize + 1} of {Math.ceil(list.total / pageSize)}
          </span>
          <Action
            disabled={offset + pageSize >= list.total}
            onClick={() => loadPage(offset + pageSize)}
          >
            Next
          </Action>
        </div>
      )}
    </section>
  )
}
export function ProcessWorkspace({ view, navigate, onSaved }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(sample))
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [runId, setRunId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)
  const batch = analysis?.input ?? sample
  function useSettings(b: Batch) {
    version.current++
    setBusy(false)
    setDraft(draftOf(b))
    setError('')
    navigate('analysis')
  }
  function reopen(r: SavedRun) {
    version.current++
    setBusy(false)
    setAnalysis({ ...r.result, input: r.input })
    setRunId(r.id)
    setDraft(draftOf(r.input))
    setError('')
    navigate('results')
  }
  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const request = ++version.current
    const input: Batch = {
      Alloy: draft.Alloy,
      Pour_Temp: Number(draft.Pour_Temp),
      Mold_Moisture: Number(draft.Mold_Moisture),
      Cooling_Time: Number(draft.Cooling_Time),
      Riser: Number(draft.Riser),
    }
    setBusy(true)
    setError('')
    try {
      const response = await api<Analysis>('/api/analyze', post(input))
      onSaved?.()
      if (request !== version.current) return
      setAnalysis(response)
      setRunId(null)
      if (form.isConnected && form.getClientRects().length) navigate('results')
    } catch (err) {
      if (request === version.current) setError(errorText(err))
    } finally {
      if (request === version.current) setBusy(false)
    }
  }
  const [heading, lead] = headings[view]
  return (
    <div className="process-workspace">
      <header className="pw-page-head">
        <div>
          <h1>{heading}</h1>
          <p>{lead}</p>
        </div>
        {runId && (view === 'results' || view === 'engineering') && (
          <span className="pw-pill">Run #{runId}</span>
        )}
      </header>
      {view === 'analysis' && (
        <div className="pw-analysis-layout">
          <form className="pw-panel pw-input-panel" onSubmit={analyze}>
            <fieldset disabled={busy}>
              <legend className="pw-form-title">Casting conditions</legend>
              <label>
                Alloy
                <select
                  value={draft.Alloy}
                  onChange={(e) => setDraft({ ...draft, Alloy: e.target.value })}
                >
                  {['Al-Si', 'Al-Si-Mg', 'Al-Si-Cu', 'Al-Mg'].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <div className="pw-field-grid">
                {fields.map((f) => (
                  <label key={f.key}>
                    {f.label}
                    <span className="pw-input-unit">
                      <input
                        name={f.key}
                        type="number"
                        min={f.min}
                        max={f.max}
                        step={f.step}
                        required
                        value={draft[f.key]}
                        onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                      />
                      {f.unit && <span>{f.unit}</span>}
                    </span>
                    <small>
                      Range {f.min} to {f.max}
                      {f.unit && ' ' + f.unit}
                    </small>
                  </label>
                ))}
              </div>
            </fieldset>
            <Failure message={error} />
            <div className="pw-form-footer">
              <span>Completed runs are saved to history.</span>
              <Action primary submit disabled={busy}>
                {busy ? 'Analyzing casting…' : 'Analyze casting'}
              </Action>
            </div>
          </form>
          <ProcessProfile draft={draft} />
        </div>
      )}
      {(view === 'results' || view === 'engineering') && !analysis && (
        <section className="pw-panel pw-empty">
          <h2>No batch selected</h2>
          <p>Analyze a set of casting conditions or reopen a run from history.</p>
          <div className="pw-actions">
            <Action primary onClick={() => navigate('analysis')}>
              Start an analysis
            </Action>
            <Action onClick={() => navigate('history')}>Open history</Action>
          </div>
        </section>
      )}
      {view === 'results' && analysis && <Estimates analysis={analysis} navigate={navigate} />}
      {view === 'engineering' && analysis && <Engineering analysis={analysis} />}
      <div key={'grid' + JSON.stringify(batch)} hidden={view !== 'scenarios'}>
        <Scenarios batch={batch} apply={useSettings} />
      </div>
      <div key={'opt' + JSON.stringify(batch)} hidden={view !== 'optimizer'}>
        <Optimizer batch={batch} apply={useSettings} />
      </div>
      {view === 'history' && <History reopen={reopen} navigate={navigate} />}
    </div>
  )
}
