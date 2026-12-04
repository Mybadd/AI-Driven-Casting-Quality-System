import { useState } from 'react'
import evaluation from './data/policy-evaluation.json'
import surface from './data/surface-evaluation.json'

const percent = (ratio: number) => (ratio * 100).toFixed(1) + '%'

const processDescription =
  `${evaluation.targets[0].test_count.toLocaleString()} test records per target, using a stratified ` +
  `${100 - evaluation.test_fraction * 100}/${evaluation.test_fraction * 100} split of the development workbook.`
const [[defectiveFlagged, defectiveMissed], [acceptableFlagged, acceptablePassed]] =
  surface.confusion_matrix
const testPhotos = surface.split_counts.test.def_front + surface.split_counts.test.ok_front
const modes = ['Binary cutoffs', 'Dashboard states', 'Photo CNN'] as const
const tables = {
  'Binary cutoffs': {
    description: processDescription,
    caption: 'Performance at the binary decision cutoffs',
    columns: ['Outcome', 'Model', 'Cutoff', 'Precision', 'Recall', 'Alert rate'],
    rows: evaluation.targets.map((t) => [
      t.target,
      t.model,
      t.threshold.toFixed(2),
      percent(t.precision),
      percent(t.recall),
      percent(t.alert_rate),
    ]),
    note: 'At the Scrap cutoff, about one in four flagged batches had an observed Scrap label. Switch to Dashboard states to see how the review band changes the alert workload.',
  },
  'Dashboard states': {
    description: processDescription,
    caption: 'Performance of the three displayed states',
    columns: [
      'Outcome',
      'High-risk',
      'Review',
      'Low-risk',
      'High-risk precision',
      'High-risk recall',
    ],
    rows: evaluation.targets.map((t) => [
      t.target,
      ...[
        t.high_risk_rate,
        t.review_rate,
        t.low_risk_rate,
        t.high_risk_precision,
        t.high_risk_recall,
      ].map(percent),
    ]),
    note: 'Scrap falls in Review for nearly 98% of the held-out batches. The High-risk cutoff catches about 1% of recorded Scrap events.',
  },
  'Photo CNN': {
    description: `${testPhotos} held-out impeller photographs from one imaging setup. Perceptually similar originals were kept in the same split.`,
    caption: 'Source appearance labels compared with predictions from the reference CNN',
    columns: ['Dataset label', 'Predicted defective', 'Predicted acceptable'],
    rows: [
      ['Defective', defectiveFlagged, defectiveMissed],
      ['Acceptable', acceptableFlagged, acceptablePassed],
    ],
    note: `The CNN used in the reference inspections classified ${defectiveFlagged + acceptablePassed} of ${testPhotos} photographs correctly (${percent((defectiveFlagged + acceptablePassed) / testPhotos)}). It missed ${defectiveMissed} labelled defects and flagged ${acceptableFlagged} acceptable parts. Performance on other cameras and part families is unmeasured.`,
  },
}

export default function Methodology() {
  const [mode, setMode] = useState<(typeof modes)[number]>('Binary cutoffs')
  const { description, caption, columns, rows, note } = tables[mode]
  return (
    <article className="aux-page">
      <header className="page-intro">
        <h1>Methodology</h1>
        <p>
          See how the process models and the casting image classifier performed on held-out data.
        </p>
      </header>
      <section className="instrument evaluation">
        <h2>Held-out evaluation</h2>
        <p className="panel-subtitle">{description}</p>
        <div className="evaluation-toggle" role="group" aria-label="Evaluation view">
          {modes.map((item) => (
            <button key={item} aria-pressed={mode === item} onClick={() => setMode(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="eval-scroll">
          <table>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, i) =>
                    i === 0 ? (
                      <th key={i} scope="row">
                        {cell}
                      </th>
                    ) : (
                      <td key={i}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="eval-note">{note}</p>
      </section>
      <div className="method-list">
        {[
          [
            'Reference data',
            'The workbook has one row per casting batch. The explorer groups observed labels by alloy and pouring temperature. A batch can carry multiple quality labels. Yield is displayed in percentage points.',
          ],
          [
            'Scoring a batch',
            'Alloy, pouring temperature, mold moisture, cooling time and riser feed three classifiers. Batch identifiers are excluded. Deployment models are fitted on all development records after evaluation. The scores require calibration before use as operating probabilities.',
          ],
          [
            'Review policy',
            'A score at least 0.10 above the binary cutoff enters High-risk. A score at least 0.10 below enters Low-risk. All scores between those boundaries enter Review.',
          ],
          [
            'Engineering explanations',
            'Signed contributions describe how each input moves the model score from its baseline in log-odds. Isolation Forest independently flags unusual input combinations. Compare both signals with inspection evidence.',
          ],
          [
            'Scenario comparisons',
            'The what-if tool varies settings within the dataset bounds. The defect optimizer searches observed same-alloy settings and compares adjustment size with estimated risk. Engineering trials establish whether an adjustment improves casting quality.',
          ],
          [
            'Validation scope',
            'The test split came from the development workbook and earlier exploratory work used the same split. Independent foundry validation and engineering approval are still needed for operational decisions. The Photo CNN view reports a separate evaluation on front-view impeller photographs.',
          ],
        ].map(([title, body]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </section>
        ))}
      </div>
    </article>
  )
}
