import React, {useEffect, useRef, useState} from 'react';
import L from 'leaflet';
import type {FeatureCollection, MultiPolygon, Polygon} from 'geojson';
import boundaries from './data/maharashtra-districts.json';
import survey from '../../data/water/supply-survey-2024.json';

export type PredictionCounts = {
 villages: number;
 scenario_scored: number;
 scenario_shortage: number;
 missing_scenario_inputs: number;
 reviewed_shortage: number;
 reviewed_enough: number;
 missing_reviewed_inputs: number;
 reviewed_shortfall_litres: number | null;
 level_counts: Record<number, number>;
 urgency_level_counts: Record<number, number>;
 field_priority_counts: Record<number, number>;
};
export type DistrictSummary = PredictionCounts & {district: string};

const outlines = boundaries as unknown as FeatureCollection<Polygon | MultiPolygon, {district: string}>;
const number = (value: number) => value.toLocaleString('en-IN');
const bands = [
 {from: 1500, label: '1,500+', color: '#8a2035'},
 {from: 750, label: '750–1,499', color: '#c44637'},
 {from: 250, label: '250–749', color: '#ed804c'},
 {from: 1, label: '1–249', color: '#f9bc79'},
 {from: 0, label: '0', color: '#fff1d4'},
];
const noData = '#dfe7e4';
const urgencyBands = [
 {from: 100, label: '100+', color: '#8a2035'},
 {from: 10, label: '10–99', color: '#c44637'},
 {from: 3, label: '3–9', color: '#ed804c'},
 {from: 1, label: '1–2', color: '#f9bc79'},
 bands[bands.length - 1],
];
const surveyBands = [
 {from: 50, label: '50%+', color: '#8a2035'},
 {from: 25, label: '25% to <50%', color: '#c44637'},
 {from: 10, label: '10% to <25%', color: '#ed804c'},
 {from: 0, label: '0% to <10%', color: '#fff1d4'},
];
const surveyAliases: Record<string, string> = {
 Ahmednagar: 'Ahilyanagar', Aurangabad: 'Chhatrapati Sambhajinagar',
 Buldana: 'Buldhana', Osmanabad: 'Dharashiv',
};
const surveyByDistrict = new Map(survey.rows.map(row => [
 surveyAliases[row.district_as_published] ?? row.district_as_published, row,
]));
const metrics = {
 scenario: {
  label: 'Prototype shortage (levels 2–5)',
  count: (row: DistrictSummary) => row.scenario_shortage,
  eligible: (row: DistrictSummary) => row.scenario_scored,
  coverage: 'scored',
 },
 severe: {
  label: 'Severe or critical urgency (levels 4–5)',
  count: (row: DistrictSummary) => row.urgency_level_counts[4] + row.urgency_level_counts[5],
  eligible: (row: DistrictSummary) => Object.values(row.urgency_level_counts).reduce((sum, n) => sum + n, 0),
  coverage: 'with an urgency level',
 },
 reviewed: {
  label: 'Reviewed projected shortage',
  count: (row: DistrictSummary) => row.reviewed_shortage,
  eligible: (row: DistrictSummary) => row.reviewed_shortage + row.reviewed_enough,
  coverage: 'assessed',
 },
};

export default function SupplyHeatMap({districts, selected, onSelect}: {
 districts: DistrictSummary[]; selected: string; onSelect: (district: string) => void;
}) {
 const [selection, setSelection] = useState<keyof typeof metrics | 'survey' | null>(null);
 const container = useRef<HTMLDivElement>(null);
 const map = useRef<L.Map | null>(null);
 const choose = useRef(onSelect);
 const hasFieldReports = districts.some(row => row.field_priority_counts[4] + row.field_priority_counts[5] > 0);
 const metric = selection ?? (hasFieldReports ? 'severe' : 'survey');
 const measure = metric === 'survey' ? null : metrics[metric];
 const legend = metric === 'severe' ? urgencyBands : measure ? bands : surveyBands;
 const selectedSurvey = surveyByDistrict.get(selected);

 useEffect(() => {choose.current = onSelect;}, [onSelect]);
 useEffect(() => {
  const instance = L.map(container.current!, {scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: false});
  map.current = instance;
  instance.fitBounds(L.geoJSON(outlines).getBounds(), {padding: [16, 16]});
  const observer = new ResizeObserver(() => instance.invalidateSize());
  observer.observe(container.current!);
  return () => {observer.disconnect(); instance.remove(); map.current = null;};
 }, []);

 useEffect(() => {
  const byName = new Map(districts.map(row => [row.district, row]));
  const instance = map.current!;
  const layer = L.geoJSON(outlines, {
   style: feature => {
    const name = feature!.properties.district;
    const row = byName.get(name);
    const value = measure
     ? row && measure.eligible(row) > 0 ? measure.count(row) : null
     : row ? surveyByDistrict.get(name)?.inadequate_quantity_percent ?? null : null;
    const fillColor = value === null ? noData : legend.find(band => value >= band.from)!.color;
    return {fillColor, fillOpacity: 1, color: name === selected ? '#162b38' : '#677d78', weight: name === selected ? 3 : 1, interactive: Boolean(row)};
   },
   onEachFeature: (feature, path) => {
    const name = feature.properties.district;
    const row = byName.get(name);
    if (!row) return;
    const surveyed = surveyByDistrict.get(name);
    const eligible = measure?.eligible(row) ?? 0;
    const details = metric === 'severe' && eligible
     ? `Level 4: ${number(row.urgency_level_counts[4])} · Level 5: ${number(row.urgency_level_counts[5])} · ${number(row.field_priority_counts[4] + row.field_priority_counts[5])} from field reports`
     : measure
     ? eligible ? `${number(measure.count(row))} · ${number(eligible)} of ${number(row.villages)} ${measure.coverage}` : `No villages ${measure.coverage}`
     : surveyed ? `${surveyed.inadequate_quantity_percent}% with inadequate tap water quantity in the 2024 survey` : 'No district survey result';
    const tooltip = document.createElement('div');
    tooltip.textContent = `${name} · ${details}`;
    path.bindTooltip(tooltip, {sticky: true});
    path.on('click', () => choose.current(name));
    path.on('add', () => {
     const element = (path as L.Path).getElement();
     element?.setAttribute('tabindex', '0');
     element?.setAttribute('role', 'button');
     element?.setAttribute('aria-label', `Filter to ${name}. ${details}`);
     element?.setAttribute('aria-pressed', String(name === selected));
     element?.addEventListener('keydown', event => {
      const key = (event as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
       event.preventDefault();
       event.stopPropagation();
       choose.current(name);
      }
     });
    });
   },
  }).addTo(instance);
  layer.eachLayer(path => {
   const polygon = path as L.Polygon & {feature?: {properties: {district: string}}};
   if (polygon.feature?.properties.district === selected) polygon.bringToFront();
  });
  return () => {layer.remove();};
 }, [districts, legend, measure, metric, selected]);

 return <section className="supply-map" aria-label="District heat map">
  <div className="supply-map-heading">
   <div><h3>District heat map</h3><p>{measure ? 'Colour shows village counts.' : 'Colour shows the surveyed household share with inadequate tap water quantity.'} Select a district to filter the figures and village list.</p></div>
   <label>Map measure<select value={metric} onChange={event => setSelection(event.target.value as typeof metric)}>
    <option value="survey">Inadequate tap water quantity · 2024 JJM survey</option>
    {Object.entries(metrics).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
   </select></label>
  </div>
  {metric === 'severe' && <p className="atlas-footnote">Uses a saved field-report priority where available and the selected prototype scenario for other villages.</p>}
  <div ref={container} className="supply-map-canvas" role="group" aria-label={`Maharashtra districts by ${measure?.label.toLowerCase() ?? 'surveyed tap water inadequacy'}`} />
  <div className="supply-map-legend" aria-label={measure ? 'Village count legend' : 'Survey percentage legend'}>
   <span><i style={{background: noData}} /> No data in scope</span>
   {[...legend].reverse().map(band => <span key={band.from}><i style={{background: band.color}} /> {band.label}</span>)}
  </div>
  {!measure && <>
   {selectedSurvey && <p><strong>{selected}</strong> · {selectedSurvey.adequate_quantity_percent}% adequate · {selectedSurvey.partially_adequate_quantity_percent}% partially adequate · {selectedSurvey.inadequate_quantity_percent}% inadequate</p>}
   <p className="atlas-footnote">Historical district estimates from {number(survey.households_sampled)} households in villages reported to have full tap coverage, surveyed July–October 2024 across {survey.district_count} districts. <a href={survey.source_url}>JJM Maharashtra report, pages 26–27</a>.</p>
  </>}
  <p className="atlas-footnote">District outlines adapted from <a href="https://www.geoboundaries.org/api/current/gbOpen/IND/ADM2/">geoBoundaries India ADM2 (2021)</a> under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>.</p>
 </section>;
}
