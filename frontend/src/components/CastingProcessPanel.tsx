
import { useState } from 'react'

type ProcessValues = {
  alloy: string
  pourTemp: number
  moldMoisture: number
  coolingTime: number
  riserRatio: number
}

export default function CastingProcessPanel() {
  const [values, setValues] = useState<ProcessValues>({
    alloy: 'A356',
    pourTemp: 710,
    moldMoisture: 3.0,
    coolingTime: 350,
    riserRatio: 1.25
  })

  const [result, setResult] = useState<null | {
    score: number
    risks: { name: string; level: string; reason: string }[]
    recommendations: string[]
  }>(null)

  const update = (key: keyof ProcessValues, value: string | number) => {
    setValues((previous) => ({ ...previous, [key]: value }))
    setResult(null)
  }

  const simulate = () => {
    const tempRisk = Math.min(100, Math.abs(values.pourTemp - 710) * 0.65)
    const moistureRisk = Math.min(100, Math.abs(values.moldMoisture - 3) * 35)
    const coolingRisk = Math.min(100, Math.abs(values.coolingTime - 350) * 0.18)
    const riserRisk = Math.min(100, Math.abs(values.riserRatio - 1.25) * 90)

    const risks = [
      {
        name: 'Pouring temperature',
        level: tempRisk > 35 ? 'Elevated' : 'Lower',
        reason: 'Deviation from the prototype reference temperature.'
      },
      {
        name: 'Mold moisture',
        level: moistureRisk > 35 ? 'Elevated' : 'Lower',
        reason: 'Deviation from the prototype reference moisture.'
      },
      {
        name: 'Cooling conditions',
        level: coolingRisk > 35 ? 'Elevated' : 'Lower',
        reason: 'Deviation from the prototype reference cooling time.'
      },
      {
        name: 'Riser ratio',
        level: riserRisk > 35 ? 'Elevated' : 'Lower',
        reason: 'Deviation from the prototype reference riser ratio.'
      }
    ]

    const averageRisk =
      (tempRisk + moistureRisk + coolingRisk + riserRisk) / 4

    const recommendations: string[] = []
    if (tempRisk > 35) recommendations.push('Review pouring temperature against the selected alloy and process specification.')
    if (moistureRisk > 35) recommendations.push('Review mold moisture and verify mold preparation records.')
    if (coolingRisk > 35) recommendations.push('Review cooling conditions and compare with actual solidification observations.')
    if (riserRisk > 35) recommendations.push('Review riser sizing and feeding design.')
    if (recommendations.length === 0) {
      recommendations.push('Inputs are near the prototype reference values. Verify the process with production measurements.')
    }

    setResult({
      score: Math.round(100 - averageRisk),
      risks,
      recommendations
    })
  }

  return (
    <section className="casting-process-panel">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PROCESS PARAMETERS</span>
          <h2>Casting Process Simulation</h2>
          <p>Explore process settings and illustrative parameter-deviation indicators.</p>
        </div>
      </div>

      <div className="casting-process-grid">
        <div className="casting-process-form">
          <label>
            Alloy
            <select
              value={values.alloy}
              onChange={(event) => update('alloy', event.target.value)}
            >
              <option value="A356">A356 Aluminium</option>
              <option value="LM6">LM6 Aluminium</option>
              <option value="AlSi10Mg">AlSi10Mg</option>
              <option value="Cast Iron">Cast Iron</option>
              <option value="Steel">Casting Steel</option>
            </select>
          </label>

          <label>
            Pouring temperature (°C)
            <input
              type="number"
              min="680"
              max="740"
              value={values.pourTemp}
              onChange={(event) => update('pourTemp', Number(event.target.value))}
            />
            <small>Prototype range: 680–740°C</small>
          </label>

          <label>
            Mold moisture (%)
            <input
              type="number"
              min="2.2"
              max="4"
              step="0.1"
              value={values.moldMoisture}
              onChange={(event) => update('moldMoisture', Number(event.target.value))}
            />
            <small>Prototype range: 2.2–4.0%</small>
          </label>

          <label>
            Cooling time (seconds)
            <input
              type="number"
              min="250"
              max="450"
              value={values.coolingTime}
              onChange={(event) => update('coolingTime', Number(event.target.value))}
            />
            <small>Prototype range: 250–450 seconds</small>
          </label>

          <label>
            Riser ratio
            <input
              type="number"
              min="1.05"
              max="1.55"
              step="0.05"
              value={values.riserRatio}
              onChange={(event) => update('riserRatio', Number(event.target.value))}
            />
            <small>Prototype range: 1.05–1.55</small>
          </label>

          <button className="primary-button" type="button" onClick={simulate}>
            Run parameter assessment
          </button>
        </div>

        <div className="casting-process-results">
          {!result ? (
            <div className="message info-message">
              <strong>Awaiting assessment</strong>
              <p>Enter process parameters and run the assessment.</p>
            </div>
          ) : (
            <>
              <div className="casting-score">
                <span>Illustrative process score</span>
                <strong>{result.score}/100</strong>
              </div>

              <h3>Parameter deviation indicators</h3>
              {result.risks.map((risk) => (
                <div className="casting-risk-row" key={risk.name}>
                  <div>
                    <strong>{risk.name}</strong>
                    <p>{risk.reason}</p>
                  </div>
                  <span className={risk.level === 'Elevated' ? 'risk-high' : 'risk-low'}>
                    {risk.level}
                  </span>
                </div>
              ))}

              <h3>Review suggestions</h3>
              <ul>
                {result.recommendations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <p className="casting-3d-note">
        This is a rule-based educational demonstration, not a thermal solver or
        trained prediction model. Its score is not a measured defect probability
        or a production-quality guarantee.
      </p>
    </section>
  )
}
