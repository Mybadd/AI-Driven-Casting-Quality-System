import { useState } from 'react'
import evidence from './data/batch-evidence.json'
import './BatchExplorer.css'

const outcomes = ['Defect', 'Porosity', 'Scrap', 'Yield'] as const
type Outcome = (typeof outcomes)[number]
type Cell = (typeof evidence.cells)[number]
const alloys = [...new Set(evidence.cells.map((cell) => cell.alloy))].sort()
const integer = new Intl.NumberFormat('en-US')
const formatRate = (rate: number | null) => (rate === null ? '—' : `${rate.toFixed(1)}%`)

function measure(cells: Cell[], outcome: Outcome) {
  const records = cells.reduce((total, cell) => total + cell.records, 0)
  const sum = cells.reduce(
    (total, cell) => total + (outcome === 'Yield' ? cell.yieldBasisPointSum : cell[outcome]),
    0,
  )
  const rate = records ? (outcome === 'Yield' ? sum / 100 : 100 * sum) / records : null
  return { records, rate, sum }
}

export default function BatchExplorer() {
  const [alloy, setAlloy] = useState('All alloys')
  const [outcome, setOutcome] = useState<Outcome>('Defect')
  const [selectedBand, setSelectedBand] = useState(710)
  const [table, setTable] = useState(false)
  const cells = evidence.cells.filter((cell) => alloy === 'All alloys' || cell.alloy === alloy)
  const cohort = measure(cells, outcome)
  const bands = evidence.overviewBins.map(({ lower, label }) => ({
    lower,
    label,
    ...measure(
      cells.filter((cell) => cell.band === lower),
      outcome,
    ),
    allAlloys: measure(
      evidence.cells.filter((cell) => cell.band === lower),
      outcome,
    ).rate,
  }))
  const selected = bands.find((band) => band.lower === selectedBand)!
  const highest = Math.max(...bands.map((band) => Math.max(band.rate ?? 0, band.allAlloys ?? 0)))
  const axisMax = Math.max(25, Math.ceil(highest / 25) * 25)
  const metric = outcome === 'Yield' ? 'Mean yield' : outcome + ' rate'
  const compareAlloys = alloy !== 'All alloys'

  return (
    <section className="be-workspace" aria-labelledby="be-heading">
      <header className="be-header">
        <h1 id="be-heading">Batch explorer</h1>
        <p>
          Explore observed quality outcomes across {integer.format(evidence.summary.records)}{' '}
          recorded castings.
        </p>
      </header>

      <div className="be-controls">
        <fieldset className="be-outcomes">
          <legend>Quality outcome</legend>
          <div className="be-options">
            {outcomes.map((item) => (
              <label key={item}>
                <input
                  type="radio"
                  name="batch-outcome"
                  value={item}
                  checked={item === outcome}
                  onChange={() => setOutcome(item)}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="be-alloy">
          <label htmlFor="be-alloy-select">Alloy</label>
          <select
            id="be-alloy-select"
            value={alloy}
            onChange={(event) => setAlloy(event.target.value)}
          >
            <option>All alloys</option>
            {alloys.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
        <p className="be-count">
          <strong>{integer.format(cohort.records)}</strong> matching batches
        </p>
      </div>

      <div className="be-layout">
        <section className="be-panel" aria-labelledby="be-chart-heading">
          <div className="be-panel-head">
            <h2 id="be-chart-heading">{metric} by pour temperature</h2>
            <button
              className="be-switch"
              type="button"
              aria-pressed={table}
              onClick={() => setTable(!table)}
            >
              {table ? 'View chart' : 'View table'}
            </button>
          </div>
          {table ? (
            <div className="be-table-scroll">
              <table className="be-table">
                <caption>
                  {alloy}, observed {metric.toLowerCase()}.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Band (°C)</th>
                    <th scope="col">Batches</th>
                    {outcome !== 'Yield' && <th scope="col">Positive</th>}
                    <th scope="col">{metric}</th>
                  </tr>
                </thead>
                <tbody>
                  {bands.map((band) => (
                    <tr key={band.lower} data-active={band.lower === selectedBand}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={band.lower === selectedBand}
                          onClick={() => setSelectedBand(band.lower)}
                        >
                          {band.label}
                        </button>
                      </th>
                      <td>{integer.format(band.records)}</td>
                      {outcome !== 'Yield' && <td>{integer.format(band.sum)}</td>}
                      <td>{formatRate(band.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div
              className="be-chart"
              role="group"
              aria-label={`Select a temperature band to inspect its observed ${metric.toLowerCase()}`}
            >
              <div className="be-axis" aria-hidden="true">
                <span>°C</span>
                <div>
                  <span>0</span>
                  <span>{axisMax / 2}%</span>
                  <span>{axisMax}%</span>
                </div>
                <span>Observed</span>
              </div>
              {bands.map((band) => (
                <button
                  key={band.lower}
                  type="button"
                  className="be-band"
                  aria-pressed={band.lower === selectedBand}
                  onClick={() => setSelectedBand(band.lower)}
                  aria-label={`${band.label} degrees Celsius, ${formatRate(band.rate)}, ${integer.format(band.records)} batches`}
                >
                  <span className="be-band-name">{band.label}</span>
                  <span className="be-track" aria-hidden="true">
                    <span className="be-midline" />
                    <span
                      className="be-fill"
                      style={{ transform: `scaleX(${(band.rate ?? 0) / axisMax})` }}
                    />
                    {compareAlloys && band.allAlloys !== null && (
                      <span
                        className="be-reference"
                        style={{ left: `${(100 * band.allAlloys) / axisMax}%` }}
                      />
                    )}
                  </span>
                  <span className="be-value">{formatRate(band.rate)}</span>
                </button>
              ))}
              <p className="be-chart-hint">
                {compareAlloys ? (
                  <>
                    <i aria-hidden="true" /> Black markers show all alloys in each band.
                  </>
                ) : (
                  'Select a temperature band to inspect its records.'
                )}
              </p>
            </div>
          )}
        </section>

        <aside className="be-detail" aria-live="polite" aria-atomic="true">
          <div className="be-detail-heading">
            <span>Selected band</span>
            <strong>{selected.label} °C</strong>
          </div>
          <h2>{metric}</h2>
          <div className="be-detail-rate">{formatRate(selected.rate)}</div>
          <p>
            {selected.records === 0
              ? 'No batch records for this alloy in the selected band.'
              : outcome === 'Yield'
                ? `Mean yield across ${integer.format(selected.records)} recorded batches.`
                : `${integer.format(selected.sum)} positive labels in ${integer.format(selected.records)} batches.`}
          </p>
          <dl>
            <div>
              <dt>{alloy}, all temperatures</dt>
              <dd>{formatRate(cohort.rate)}</dd>
            </div>
            {compareAlloys && (
              <div>
                <dt>All alloys, same band</dt>
                <dd>{formatRate(selected.allAlloys)}</dd>
              </div>
            )}
          </dl>
        </aside>
      </div>
      <footer className="be-source">
        <strong>RAT readings workbook</strong>
        <span>
          Observed outcomes grouped by whole-degree pour temperature. These comparisons describe
          historical batches.
        </span>
      </footer>
    </section>
  )
}
