import React, {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {Api} from '../api-types';
import type {DistrictSummary, PredictionCounts} from './SupplyHeatMap';

const SupplyHeatMap = lazy(() => import('./SupplyHeatMap'));
const pageSize = 25;
const number = (value: number) => value.toLocaleString('en-IN');
const householdBasis: Record<string, string> = {
 public_village_name_match: 'Public profile matched by name and district',
 district_median: 'District median household estimate',
};

type FieldPriority = {
 priority_level: number;
 reported_on: string; note: string; source_url: string;
};
type FieldReport = FieldPriority & {id: string; name: string; district: string};
const fieldDate = new Intl.DateTimeFormat('en-IN', {dateStyle: 'medium', timeZone: 'UTC'});

function FieldReportSource({report}: {report: FieldPriority}) {
 return <small className="atlas-table-agency">{fieldDate.format(new Date(report.reported_on))} · {report.note} <a href={report.source_url} target="_blank" rel="noreferrer">Source</a></small>;
}

export function FieldReportPriority({report}: {report: FieldPriority}) {
 return <>
  <span className="badge bad">Level {report.priority_level} · {report.priority_level === 5 ? 'Critical' : 'Severe'} priority</span>
  <small className="atlas-table-agency">Field report</small>
  <FieldReportSource report={report}/>
 </>;
}

function UrgencyFollowUp({reports, onSelect}: {reports: FieldReport[]; onSelect: (id: string) => void}) {
 const groups = [
  {level: 5, label: 'Critical', villages: reports.filter(report => report.priority_level === 5)},
  {level: 4, label: 'Severe', villages: reports.filter(report => report.priority_level === 4)},
 ].filter(group => group.villages.length);
 if (!groups.length) return null;
 return <section className="supply-map" aria-label="Severe and critical village follow-up">
  <div className="supply-map-heading"><h3>Severe and critical village follow-up</h3><span className="badge warn">Field reports</span></div>
  <p>Follow-up priorities are based on the dated reports below. Current 7- or 15-day water need is unverified.</p>
  <div className="supply-field-grid">
   {groups.map(group => <article key={group.level}>
    <h4><span className="badge bad">Level {group.level} · {group.label} priority</span> · {group.villages.length} villages</h4>
    <ul>{group.villages.map(village => <li key={village.id}>
     <button type="button" className="secondary" onClick={() => onSelect(village.id)}>{village.name}</button> · {village.district}
     <FieldReportSource report={village}/>
    </li>)}</ul>
   </article>)}
  </div>
 </section>;
}

type Scenario = {label: string; net_capacity_to_reference_demand: [number, number]};
type ScenarioChoices = Record<string, Scenario>;
type VillageRow = {
 id: string; name: string; district: string; taluka: string;
 scenario_level: number | null; scenario_label: string | null;
};
type Result = {
 days: number; scenario: string; issued_on: string; scenario_generated_at: string | null;
 scenario_draws?: number | null;
 districts: string[]; district_summaries: DistrictSummary[]; total: number;
 scenarios: ScenarioChoices; rows: VillageRow[];
 counts: PredictionCounts; level_labels: Record<number, string>;
 field_reports: FieldReport[];
};

function rangeText(scenario: Scenario) {
 return scenario.net_capacity_to_reference_demand.map(value => Math.round(value * 100) + '%').join(' to ');
}

function drawText(counts: number[]) {
 const levels = counts.flatMap((count, level) => count ? [level] : []);
 const total = counts.reduce((sum, count) => sum + count, 0);
 const shortage = counts.slice(2).reduce((sum, count) => sum + count, 0);
 const range = levels.length === 1 ? `Level ${levels[0]}` : `Levels ${levels[0]}–${levels[levels.length - 1]}`;
 return `${range} · ${shortage} of ${total} runs showed shortage`;
}

export function VillagePredictions({api, compact = false, showSummary = true, refresh, onSelect, onBrowse}: {
 api: Api; compact?: boolean; showSummary?: boolean; refresh: number; onSelect: (id: string) => void; onBrowse: () => void;
}) {
 const [days, setDays] = useState(7);
 const [scenario, setScenario] = useState('tight_supply');
 const [view, setView] = useState('all');
 const [district, setDistrict] = useState('');
 const [level, setLevel] = useState('');
 const [search, setSearch] = useState('');
 const [query, setQuery] = useState('');
 const [offset, setOffset] = useState(0);
 const [result, setResult] = useState<Result | null>(null);
 const [error, setError] = useState('');
 const [loading, setLoading] = useState(true);
 const previousRefresh = useRef(refresh);
 const limit = compact ? 5 : pageSize;

 useEffect(() => {
  let active = true;
  const forceRefresh = previousRefresh.current !== refresh;
  previousRefresh.current = refresh;
  setLoading(true);
  setError('');
  const params = new URLSearchParams({days: String(days), scenario, view, district, q: query, offset: String(offset), limit: String(limit)});
  if (level !== '') params.set('level', level);
  api.request<Result>('/supply-predictions?' + params, 'GET', undefined, undefined, forceRefresh ? 'no-cache' : undefined)
   .then(value => {if (active) setResult(value);})
   .catch((failure: Error) => {if (active) {setResult(null); setError(failure.message);}})
   .finally(() => {if (active) setLoading(false);});
  return () => {active = false;};
 }, [api, days, scenario, view, district, query, level, offset, limit, refresh]);

 const assumption = result?.scenarios[result.scenario];
 const chooseDistrict = (name: string) => {setDistrict(name); setOffset(0);};
 const chooseLevel = (value: string) => {setLevel(value); setOffset(0);};
 return <section className="card" aria-label="Village water predictions" aria-busy={loading}>
  <h2>Village water predictions</h2>
  <p>Reviewed projections use current village records. Prototype estimates use assumed water supply and historical district conditions.</p>
  {!compact && result?.field_reports && <UrgencyFollowUp reports={result.field_reports} onSelect={onSelect}/>}
  {!compact && <>
   <div className="filters">
    <label>Prediction horizon<select value={days} onChange={e => {setDays(Number(e.target.value)); setOffset(0);}}><option value={7}>7 days</option><option value={15}>15 days</option></select></label>
    <label>Supply scenario<select value={scenario} onChange={e => {setScenario(e.target.value); setOffset(0);}}><option value="tight_supply">Tight supply</option><option value="lower_supply">Lower supply</option></select></label>
    <label>Show villages<select value={view} onChange={e => {setView(e.target.value); setOffset(0);}}>
     <option value="all">All villages</option><option value="reviewed_shortage">Reviewed projected shortage</option>
     <option value="scenario_shortage">Shortage in selected scenario</option><option value="insufficient_data">Missing reviewed inputs</option>
    </select></label>
    <label>Prediction district<select value={district} onChange={e => chooseDistrict(e.target.value)}>
     <option value="">All districts</option>{result?.districts.map(name => <option key={name}>{name}</option>)}
    </select></label>
   </div>
   <form className="filters" onSubmit={e => {e.preventDefault(); setQuery(search.trim()); setOffset(0);}}>
    <label>Search predictions<input value={search} maxLength={200} onChange={e => setSearch(e.target.value)} placeholder="Village, taluka, district or LGD code" /></label>
    <button type="submit">Search predictions</button>
   </form>
  </>}
  {error && <p role="alert" className="error">{error}</p>}
  {loading && <p role="status">Loading village predictions…</p>}
  {result && <>
   {showSummary && <div className="stats supply-stats">
    <article><span>Villages</span><strong>{number(result.counts.villages)}</strong><small>Within the selected scope</small></article>
    <article><span>Scenario shortage</span><strong>{number(result.counts.scenario_shortage)}</strong><small>{result.scenario_draws ? 'Most common level was 2–5' : `Of ${number(result.counts.scenario_scored)} scored villages`}</small></article>
    <article><span>Missing reviewed inputs</span><strong>{number(result.counts.missing_reviewed_inputs)}</strong><small>Current supply outlook unknown</small></article>
    {!compact && <>
     <article><span>Severe or critical</span><strong>{number(result.counts.urgency_level_counts[4] + result.counts.urgency_level_counts[5])}</strong><small>{number(result.counts.field_priority_counts[4] + result.counts.field_priority_counts[5])} from field reports</small></article>
     <article><span>Missing prototype estimates</span><strong>{number(result.counts.missing_scenario_inputs)}</strong><small>Of {number(result.counts.villages)} villages in scope</small></article>
    </>}
   </div>}
   {assumption && <p className="muted">{assumption.label} assumes net supply capacity of {rangeText(assumption)} of reference demand. Scenario levels 2–5 indicate a shortage under those assumptions.</p>}
   {result.scenario_draws ? <p>Each prototype estimate uses {result.scenario_draws} runs with different assumed operating conditions. The prototype estimate shows the most frequent level. Shares describe the simulation runs.</p>
    : result.counts.scenario_scored > 0 && result.counts.scenario_shortage === result.counts.scenario_scored && <p>Every scored village shows a shortage under this scenario. Current village records are needed to identify where action is needed.</p>}
   {!result.scenario_generated_at && <p>The prototype snapshot is unavailable. Reviewed projections remain available wherever current inputs exist.</p>}
   {!compact && <>
    <Suspense fallback={<p role="status">Loading district heat map…</p>}>
     <SupplyHeatMap districts={result.district_summaries} selected={district} onSelect={chooseDistrict}/>
    </Suspense>
    <section aria-label="Village counts by urgency">
     <h3>Village counts by urgency</h3>
     <p>Each village is counted once. Saved field priorities take precedence, and other villages use the {result.days}-day prototype level. Select a level to filter the village list.</p>
     <div className="supply-levels">
      {Object.entries(result.level_labels).map(([value, label]) => <button type="button" key={value}
       aria-pressed={level === value} onClick={() => {chooseLevel(level === value ? '' : value); setView('all');}}>
       <span className={'badge ' + (Number(value) >= 4 ? 'bad' : Number(value) >= 1 ? 'warn' : 'good')}>Level {value} · {label}</span>
       <strong>{number(result.counts.urgency_level_counts[Number(value)])}</strong>
       {result.counts.field_priority_counts[Number(value)] > 0 && <small>{number(result.counts.field_priority_counts[Number(value)])} from field reports</small>}
      </button>)}
     </div>
    </section>
    <div className="filters">
     <label>Urgency level<select value={level} onChange={e => chooseLevel(e.target.value)}>
      <option value="">All levels</option>
      {Object.entries(result.level_labels).map(([value, label]) => <option key={value} value={value}>Level {value} · {label}</option>)}
     </select></label>
    </div>
   </>}
  </>}
  {result && !loading && <>
   {result.rows.length ? <div className="atlas-table-scroll"><table>
    <thead><tr><th>Village</th><th>{days}-day model estimate</th></tr></thead>
    <tbody>{result.rows.map(row => <tr key={row.id}>
     <td><button type="button" className="secondary" onClick={() => onSelect(row.id)}>{row.name}</button><small className="atlas-table-agency">{row.district} · {row.taluka} · {row.id}</small></td>
     <td>{row.scenario_level === null ? 'No model estimate available' :
      <span className={'badge ' + (row.scenario_level >= 4 ? 'bad' : row.scenario_level >= 1 ? 'warn' : 'good')}>Level {row.scenario_level} · {row.scenario_label}</span>}</td>
    </tr>)}</tbody>
   </table></div> : <p>No villages match these filters.</p>}
   {compact ? <button type="button" className="secondary" onClick={onBrowse}>Browse all village predictions</button> : <div className="filters">
    <button type="button" className="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>Previous</button>
    <span>{result.total ? `${number(offset + 1)}–${number(Math.min(offset + limit, result.total))} of ${number(result.total)}` : '0 results'}</span>
    <button type="button" className="secondary" disabled={offset + limit >= result.total} onClick={() => setOffset(offset + limit)}>Next</button>
   </div>}
  </>}
 </section>;
}

export function VillageScenario({prototype}: {prototype: {
 scenarios: Record<string, Record<string, number>>; assumptions: ScenarioChoices;
 scenario_draw_counts?: Record<string, Record<string, number[]>>;
 reference_date?: string; household_basis?: string; households?: number; missing_inputs?: string[];
}}) {
 const hasEstimates = Object.keys(prototype.scenarios).length > 0;
 return <section className="card" aria-label="Village prototype estimates">
  <h3>Prototype estimates</h3>
  {hasEstimates ? <>
   <p>Historical reference {prototype.reference_date} · {householdBasis[prototype.household_basis ?? '']} · {prototype.households?.toLocaleString('en-IN')} households used to size the scenario.</p>
   {Object.entries(prototype.scenarios).map(([key, levels]) => <div key={key}>
    <p><b>{prototype.assumptions[key].label}</b> · {rangeText(prototype.assumptions[key])} assumed net supply capacity</p>
    {[7, 15].map(days => <p key={days}>{days} days · {prototype.scenario_draw_counts?.[key]?.[days] ? drawText(prototype.scenario_draw_counts[key][days]) : `Level ${levels[days]}`}</p>)}
   </div>)}
   <p>Level 5 represents a simulated critical household shortfall. Use the reviewed projection above to see what current records support.</p>
  </> : <p>{prototype.missing_inputs?.join('. ') || 'Scenario estimate unavailable.'}</p>}
 </section>;
}
