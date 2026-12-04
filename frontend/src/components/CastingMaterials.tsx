
import { useState } from 'react'

type Alloy = {
  name: string
  family: string
  density: string
  applications: string
  description: string
}

type MoldMaterial = {
  name: string
  type: string
  properties: string
  applications: string
}

const alloys: Alloy[] = [
  { name: 'A356', family: 'Aluminium-silicon-magnesium', density: '2.68 g/cm³', applications: 'Automotive wheels, structural parts', description: 'Heat-treatable aluminium casting alloy.' },
  { name: 'LM6', family: 'Aluminium-silicon', density: '2.65 g/cm³', applications: 'Marine and corrosion-resistant castings', description: 'High-silicon aluminium casting alloy.' },
  { name: 'AlSi10Mg', family: 'Aluminium-silicon-magnesium', density: '2.68 g/cm³', applications: 'Lightweight and complex components', description: 'Commonly used in precision casting and additive manufacturing.' },
  { name: 'A319', family: 'Aluminium-silicon-copper', density: '2.79 g/cm³', applications: 'Automotive engine components', description: 'Aluminium casting alloy with copper addition.' },
  { name: 'A380', family: 'Aluminium-silicon-copper', density: '2.74 g/cm³', applications: 'Die-cast housings and enclosures', description: 'Widely used pressure die-casting alloy.' },
  { name: 'AZ91D', family: 'Magnesium-aluminium-zinc', density: '1.81 g/cm³', applications: 'Lightweight housings', description: 'Common magnesium die-casting alloy.' },
  { name: 'Gray Cast Iron', family: 'Ferrous iron-carbon-silicon', density: '7.2 g/cm³', applications: 'Machine bases, housings', description: 'Good damping and machinability.' },
  { name: 'Ductile Iron', family: 'Nodular cast iron', density: '7.1 g/cm³', applications: 'Pipes, gears, heavy components', description: 'Higher ductility than gray cast iron.' },
  { name: 'Cast Steel', family: 'Ferrous steel', density: '7.8 g/cm³', applications: 'Heavy-duty engineering components', description: 'Used where strength and toughness are required.' },
  { name: 'Bronze', family: 'Copper-tin alloy', density: '8.8 g/cm³', applications: 'Bushes, bearings, marine parts', description: 'Copper-based casting alloy.' }
]

const molds: MoldMaterial[] = [
  { name: 'Silica Sand', type: 'Sand mold', properties: 'Common silica-based molding sand; properties depend on grain size and binder.', applications: 'General sand casting' },
  { name: 'Green Sand', type: 'Moist sand mold', properties: 'Sand, clay binder and water; moisture affects mold behavior.', applications: 'High-volume foundry production' },
  { name: 'Resin-Bonded Sand', type: 'Chemical-bonded sand', properties: 'Sand bonded using a resin system; curing controls mold strength.', applications: 'Complex cores and molds' },
  { name: 'Ceramic Shell', type: 'Investment mold', properties: 'Refractory ceramic shell; suitable for detailed geometries.', applications: 'Precision investment casting' },
  { name: 'Graphite Mold', type: 'Permanent or semi-permanent mold', properties: 'Graphite tooling with high thermal conductivity.', applications: 'Selected non-ferrous casting processes' }
]

export default function CastingMaterials() {
  const [selectedAlloy, setSelectedAlloy] = useState('A356')
  const [selectedMold, setSelectedMold] = useState('Green Sand')
  const [search, setSearch] = useState('')

  const filteredAlloys = alloys.filter((alloy) =>
    `${alloy.name} ${alloy.family} ${alloy.applications}`
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  const alloy = alloys.find((item) => item.name === selectedAlloy)!
  const mold = molds.find((item) => item.name === selectedMold)!

  return (
    <section className="casting-materials-panel">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MATERIAL LIBRARY</span>
          <h2>Alloy and Mold Database</h2>
          <p>Browse material information and select materials for your casting study.</p>
        </div>
      </div>

      <div className="casting-materials-grid">
        <div className="casting-material-card">
          <h3>Alloy database</h3>
          <input
            type="search"
            placeholder="Search alloys..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <div className="casting-material-list">
            {filteredAlloys.map((item) => (
              <button
                type="button"
                key={item.name}
                className={`casting-material-option ${selectedAlloy === item.name ? 'selected' : ''}`}
                onClick={() => setSelectedAlloy(item.name)}
              >
                <strong>{item.name}</strong>
                <span>{item.family}</span>
              </button>
            ))}
            {filteredAlloys.length === 0 && <p>No matching alloys found.</p>}
          </div>

          <div className="casting-material-detail">
            <h4>{alloy.name}</h4>
            <p>{alloy.description}</p>
            <dl>
              <dt>Family</dt><dd>{alloy.family}</dd>
              <dt>Reference density</dt><dd>{alloy.density}</dd>
              <dt>Applications</dt><dd>{alloy.applications}</dd>
            </dl>
          </div>
        </div>

        <div className="casting-material-card">
          <h3>Mold material database</h3>
          <div className="casting-material-list">
            {molds.map((item) => (
              <button
                type="button"
                key={item.name}
                className={`casting-material-option ${selectedMold === item.name ? 'selected' : ''}`}
                onClick={() => setSelectedMold(item.name)}
              >
                <strong>{item.name}</strong>
                <span>{item.type}</span>
              </button>
            ))}
          </div>

          <div className="casting-material-detail">
            <h4>{mold.name}</h4>
            <p>{mold.properties}</p>
            <dl>
              <dt>Material type</dt><dd>{mold.type}</dd>
              <dt>Applications</dt><dd>{mold.applications}</dd>
            </dl>
          </div>
        </div>
      </div>

      <p className="casting-3d-note">
        Material information is a general educational reference. Verify alloy
        composition, certified properties, mold specifications and process
        compatibility against supplier and foundry documentation.
      </p>
    </section>
  )
}
