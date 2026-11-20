import math
import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import httpx

from .administration import notices
from .planning import weather_grid
from .retrieval import SCHEME_LINKS, market_records, retrieve_documents
from .supply_outlook import supply_outlook

LOCAL_TIME = ZoneInfo('Asia/Kolkata')
WEATHER_SOURCE = 'https://open-meteo.com/en/docs'


async def current_weather(village):
    grid = weather_grid(village.latitude, village.longitude)
    if not grid:
        return {'status': 'unavailable', 'reason': 'Village coordinates are missing'}
    latitude, longitude = map(float, grid.split(':'))
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            response = await client.get('https://api.open-meteo.com/v1/forecast', params={
                'latitude': latitude, 'longitude': longitude, 'timezone': LOCAL_TIME.key,
                'current': 'temperature_2m,precipitation,weather_code',
            })
            response.raise_for_status()
            data = response.json()
        current, units = data['current'], data['current_units']
        reported_at = datetime.fromisoformat(current['time']).replace(tzinfo=LOCAL_TIME)
        age = datetime.now(LOCAL_TIME) - reported_at
        if not -timedelta(minutes=15) <= age <= timedelta(hours=1):
            raise ValueError('Stale current weather')
        if (not all(math.isfinite(current[key]) for key in ('temperature_2m', 'precipitation', 'weather_code', 'interval'))
                or current['interval'] <= 0 or current['precipitation'] < 0
                or units.get('temperature_2m') != '°C' or units.get('precipitation') != 'mm'):
            raise ValueError('Missing current conditions')
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        return {'status': 'unavailable', 'reason': 'No fresh weather estimate from Open-Meteo', 'source': WEATHER_SOURCE}
    return {'status': 'current', 'source': WEATHER_SOURCE, 'estimate_type': 'modelled grid conditions',
            'as_of': reported_at.isoformat(), 'temperature': current['temperature_2m'],
            'temperature_unit': units['temperature_2m'], 'precipitation': current['precipitation'],
            'precipitation_unit': units['precipitation'], 'interval_seconds': current['interval'],
            'wmo_weather_code': current['weather_code']}


def relevant_markets(db, village, question):
    question = ' '.join(re.findall(r'[\w\u0900-\u097F]+', question.casefold()))
    nearby_names = {village.name.casefold(), village.taluka.casefold(), village.district.casefold()}
    quotes = []
    for record in market_records(db):
        quote = record.payload
        local = any(str(value).strip().casefold() in nearby_names for value in (
            quote.get('market'), (quote.get('original') or {}).get('district')))
        mentioned = any(
            len(name) > 2 and f' {name} ' in f' {question} '
            for name in (' '.join(re.findall(r'[\w\u0900-\u097F]+', str(quote.get(key, '')).casefold()))
                         for key in ('market', 'commodity', 'variety'))
        )
        if (local or mentioned) and all(quote.get(key) is not None for key in ('price', 'units', 'source_date', 'source')):
            quotes.append({**{key: quote.get(key) for key in ('market', 'commodity', 'variety', 'price', 'units', 'source_date', 'source')},
                           'record_id': record.id, 'matched_by': 'question' if mentioned else 'registry_place_name'})
    quotes.sort(key=lambda q: q['matched_by'] != 'question')
    return quotes[:8]


async def assistant_context(body, village, user, db):
    from .main import baseline_data, outlook

    supply = supply_outlook(village.id, user, db)
    selected = next(row for row in supply['outlooks'] if row['days'] == body.days)
    horizons = [{key: row.get(key) for key in ('days', 'status', 'verdict', 'shortage_litres', 'first_shortage_date')}
                for row in supply['outlooks']]
    local_notices = notices(village.id, user, db)
    return {
        'village': {'id': village.id, 'name': village.name, 'taluka': village.taluka, 'district': village.district},
        'local_date': supply['issued_on'],
        'weather': await current_weather(village),
        'budget': baseline_data(db, village.id, body.days),
        'outlook': {**selected, 'target': 'water_supply_sufficiency',
                    'status': 'unavailable' if selected['status'] == 'insufficient_data' else selected['status'],
                    'assumptions': supply['assumptions']},
        'supply_horizons': horizons,
        'groundwater_outlook': outlook(village.id, body.days, user, db),
        'staff_supply_scenario': supply['prototype'],
        'market_quotes': relevant_markets(db, village, body.question),
        'scheme_links': SCHEME_LINKS,
        'official_documents': retrieve_documents(db, body.question),
        'local_notices': [{key: notice.get(key) for key in (
            'id', 'title', 'passage', 'source', 'source_date', 'valid_until', 'applicability_note'
        )} for notice in local_notices[:5]],
    }
