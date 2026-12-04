import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  ChartNoAxesCombined,
  CircleGauge,
  ClipboardList,
  Crosshair,
  Database,
  ScanLine,
  SlidersHorizontal,
  TriangleAlert,
} from 'lucide-react'
import { summary, overviewBins } from './data/batch-evidence.json'
import foundryImage from './assets/foundry-pour.webp'

type Destination = 'analysis' | 'explorer' | 'image' | 'scenarios' | 'optimizer'
const metrics = { Defect: 'defectRate', Porosity: 'porosityRate', Scrap: 'scrapRate' } as const
type Outcome = keyof typeof metrics

function OutcomePlot() {
  const [outcome, setOutcome] = useState<Outcome>('Defect')
  const [pinned, setPinned] = useState<number | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const key = metrics[outcome]
  const selected = hover ?? pinned
  const cap = Math.max(50, Math.ceil(Math.max(...overviewBins.map((bin) => bin[key])) / 10) * 10)
  const x = (i: number) => 5 + (90 * i) / (overviewBins.length - 1)
  const y = (value: number) => 95 - (value / cap) * 88
  const path = overviewBins.map((bin, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(bin[key])).join(' ')
  const detail = selected === null ? null : overviewBins[selected]
  return (
    <div className="outcomes">
      <div className="plot-controls">
        <div className="segments" role="group" aria-label="Observed outcome">
          {(Object.keys(metrics) as Outcome[]).map((item) => (
            <button key={item} aria-pressed={outcome === item} onClick={() => setOutcome(item)}>
              {item}
            </button>
          ))}
        </div>
        <span className="plot-unit">% of batches</span>
      </div>
      <div className="plot-area">
        <div className="y-labels" aria-hidden="true">
          {[cap, cap * 0.75, cap * 0.5, cap * 0.25, 0].map((v) => (
            <span key={v}>{Number(v.toFixed(1))}%</span>
          ))}
        </div>
        <div className="plot-data">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75, 1].map((n) => (
              <line key={n} className="gridline" x1="0" x2="100" y1={y(n * cap)} y2={y(n * cap)} />
            ))}
            <path className="plot-fill" d={path + ' L95 95 L5 95 Z'} />
            <path className="plot-line" d={path} />
          </svg>
          {overviewBins.map((bin, i) => (
            <button
              key={bin.label}
              className={'chart-point' + (selected === i ? ' selected' : '')}
              style={{ left: x(i) + '%', top: y(bin[key]) + '%' }}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-pressed={pinned === i}
              onClick={() => setPinned(pinned === i ? null : i)}
              aria-label={`${bin.label} degrees, ${bin[key].toFixed(1)} percent ${outcome.toLowerCase()}, ${bin.records} batches`}
            />
          ))}
        </div>
      </div>
      <div className="x-labels" aria-hidden="true">
        {overviewBins.map((bin, i) => (
          <span key={bin.label} style={{ left: x(i) + '%' }}>
            {bin.label}
          </span>
        ))}
      </div>
      <div className="plot-caption">
        <span>
          <i />
          Observed {outcome.toLowerCase()}
        </span>
        <span aria-live="polite">
          {detail
            ? `${detail.label} °C / ${detail[key].toFixed(1)}% / ${detail.records.toLocaleString()} batches`
            : 'Pouring temperature (°C)'}
        </span>
      </div>
    </div>
  )
}

export default function Overview({ navigate }: { navigate: (view: Destination) => void }) {
  const statistics = [
    {
      title: 'Casting records',
      value: summary.records.toLocaleString(),
      caption: 'Historical batches',
      Icon: Database,
    },
    {
      title: 'Mean yield',
      value: summary.meanYield.toFixed(1) + '%',
      caption: 'Across recorded batches',
      Icon: CircleGauge,
    },
    {
      title: 'Observed defects',
      value: summary.defectRate.toFixed(1) + '%',
      caption: 'Batches labelled defective',
      Icon: TriangleAlert,
    },
    {
      title: 'Alloy families',
      value: String(summary.alloyCount),
      caption: 'In the reference dataset',
      Icon: Boxes,
    },
  ]
  const tasks = [
    {
      view: 'analysis',
      Icon: ClipboardList,
      label: 'Batch analysis',
      description: 'Score a set of process readings',
    },
    {
      view: 'scenarios',
      Icon: SlidersHorizontal,
      label: 'What-if explorer',
      description: 'Compare changes to a batch',
    },
    {
      view: 'optimizer',
      Icon: Crosshair,
      label: 'Defect optimizer',
      description: 'Find lower-risk historical settings',
    },
    {
      view: 'image',
      Icon: ScanLine,
      label: 'Visual inspection',
      description: 'Inspect a casting surface',
    },
  ] as const
  return (
    <div className="overview-page">
      <section className="foundry-banner">
        <img src={foundryImage} alt="" fetchPriority="high" />
        <div className="banner-content">
          <h1>Foundry overview</h1>
          <p>Explore casting quality and investigate the conditions behind each batch.</p>
          <div className="banner-actions">
            <button className="solid-action" onClick={() => navigate('analysis')}>
              Analyze a batch <ArrowRight size={17} />
            </button>
            <button className="banner-link" onClick={() => navigate('explorer')}>
              Explore records <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
      </section>
      <section className="snapshot" aria-labelledby="snapshot-heading">
        <div className="section-line">
          <h2 id="snapshot-heading">Dataset snapshot</h2>
          <span>Workbook observations</span>
        </div>
        <div className="metric-strip">
          {statistics.map(({ title, value, caption, Icon }) => (
            <article key={title} className="metric">
              <div>
                <span>{title}</span>
                <Icon size={17} />
              </div>
              <strong>{value}</strong>
              <small>{caption}</small>
            </article>
          ))}
        </div>
      </section>
      <div className="overview-panels">
        <section className="instrument">
          <div className="instrument-head">
            <h2>Quality profile</h2>
            <button
              className="icon-link"
              aria-label="Open batch explorer"
              onClick={() => navigate('explorer')}
            >
              <ArrowUpRight size={19} />
            </button>
          </div>
          <p className="panel-subtitle">Observed outcomes by pouring temperature</p>
          <OutcomePlot />
        </section>
        <section className="instrument tools-panel">
          <div className="instrument-head">
            <h2>Engineering tools</h2>
            <ChartNoAxesCombined size={19} />
          </div>
          <div className="tools-list">
            {tasks.map(({ view, Icon, label, description }) => (
              <button key={view} onClick={() => navigate(view)}>
                <span className="tool-icon">
                  <Icon size={19} />
                </span>
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
                <ArrowUpRight className="tool-arrow" size={16} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
