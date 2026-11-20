import json
from datetime import datetime

import httpx

from services.api.assistant_context import LOCAL_TIME
from services.api.config import settings
from services.api.db import Record, Village


def test_assistant_and_markets_use_current_scoped_evidence(setup, monkeypatch):
    client, factory, headers = setup
    with factory() as db:
        village = db.get(Village, 'TEST-A')
        village.name, village.taluka, village.district = 'Testgaon', 'Test Taluka', 'Test District'
        village.latitude, village.longitude = 17.98, 74.43
        quote = {'commodity': 'Onion', 'market': 'Test Taluka', 'units': 'INR/quintal',
                 'source': 'https://example.test/market', 'source_date': '2026-11-03'}
        notice = {'source': 'https://example.test/notice', 'source_date': '2026-01-01',
                  'title': 'Irrigation subsidy notice', 'passage': 'Contact the local office.'}
        db.add_all([
            Record(kind='market', key='onion', version=1, payload={**quote, 'price': 500}),
            Record(kind='market', key='onion', version=2, payload={**quote, 'price': 650}),
            Record(kind='document', key='irrigation', payload={**notice, 'passage': 'Official irrigation subsidy guidance.'}),
            Record(kind='notice', key='local', payload={**notice, 'village_id': 'TEST-A', 'valid_until': '2099-12-31'}),
            Record(kind='notice', key='other', payload={**notice, 'village_id': 'TEST-B', 'valid_until': '2099-12-31', 'title': 'Other village'}),
            Record(kind='notice', key='expired', payload={**notice, 'village_id': 'TEST-A', 'valid_until': '2000-01-01', 'title': 'Expired'}),
            Record(kind='forecast', key='TEST-A', payload={'status': 'available', 'daily': [{'groundwater_depth_m_bgl': 4.2}]}),
        ])
        db.commit()

    outgoing = []
    async_client = httpx.AsyncClient

    def provider(request):
        if request.url.host == 'api.open-meteo.com':
            assert request.url.params['latitude'] == '18.0'
            return httpx.Response(200, json={
                'current': {'time': datetime.now(LOCAL_TIME).strftime('%Y-%m-%dT%H:%M'), 'interval': 900,
                            'temperature_2m': 27, 'precipitation': 0, 'weather_code': 1},
                'current_units': {'temperature_2m': '°C', 'precipitation': 'mm'},
            })
        assert request.url.host == 'generativelanguage.googleapis.com'
        outgoing.append(json.loads(json.loads(request.content)['contents'][0]['parts'][0]['text']))
        return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': 'Here is the latest information for Testgaon.'}]}}]})

    monkeypatch.setattr(httpx, 'AsyncClient', lambda **kwargs: async_client(transport=httpx.MockTransport(provider), **kwargs))
    monkeypatch.setattr(settings, 'gemini_api_key', 'test-key')
    monkeypatch.setattr(settings, 'gemini_model', 'test-model')
    market = client.get('/api/v1/markets', params={'market': ' test taluka '}, headers=headers['f']).json()
    assert [quote['payload']['price'] for quote in market['quotes']] == [650]
    schemes = client.get('/api/v1/schemes', headers=headers['f']).json()
    assert schemes['links'] and schemes['documents'] and not schemes['eligibility_verified']

    question = {'village_id': 'TEST-A', 'language': 'en',
                'question': 'Which village, current weather, groundwater and water supply, onion price and irrigation subsidy?'}
    fallback = client.post('/api/v1/assistant/messages', headers=headers['f'], json=question)
    assert fallback.status_code == 200, fallback.text
    fallback = fallback.json()
    assert not outgoing
    assert all(fragment in fallback['text'] for fragment in ('Testgaon', '27 °C', '650 INR/quintal', 'Irrigation subsidy notice'))
    answer = client.post('/api/v1/assistant/messages', headers=headers['f'], json={**question, 'consent': True})
    assert answer.status_code == 200, answer.text
    assert answer.json()['mode'] == 'gemini_explanation'
    evidence = outgoing[0]['evidence']
    assert evidence['village']['name'] == 'Testgaon'
    assert evidence['weather']['status'] == 'current'
    assert [row['days'] for row in evidence['supply_horizons']] == [7, 15]
    assert evidence['groundwater_outlook']['daily'][0]['groundwater_depth_m_bgl'] == 4.2
    assert evidence['staff_supply_scenario'] is None
    assert [row['title'] for row in evidence['local_notices']] == ['Irrigation subsidy notice']
    assert evidence['scheme_links'] == schemes['links']
    assert evidence['official_documents'][0]['passage'] == 'Official irrigation subsidy guidance.'


def test_missing_coordinates_still_answers_weather_question(setup):
    client, _, headers = setup
    response = client.post('/api/v1/assistant/messages', headers=headers['f'], json={
        'village_id': 'TEST-A', 'language': 'en', 'question': 'What is the current weather?',
    })
    assert response.status_code == 200
    assert response.json()['evidence']['weather']['status'] == 'unavailable'
    assert 'Current weather is unavailable for TEST FIXTURE ONLY' in response.json()['text']
