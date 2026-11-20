import json
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
from services.api.db import Record, Village
from services.api.calculations import budget


def supply_fixture(setup,valid_days=30,confirmed=True,sectors=('household','agriculture','livestock','other')):
    client,factory,headers=setup
    today=datetime.now(ZoneInfo('Asia/Kolkata')).date()
    with factory() as db:
        source=Record(kind='supply_source',key='TEST-SOURCE',payload={'valid_until':(today+timedelta(days=valid_days)).isoformat()})
        db.add(source);db.flush()
        for sector in sectors:
            db.add(Record(kind='baseline',key='TEST-A:'+sector,payload={'litres_per_day':100,'valid_from':today.isoformat(),
                'valid_to':(today+timedelta(days=30)).isoformat(),'reference_start':today.isoformat(),'reference_end':today.isoformat(),
                'source':'TEST demand evidence','assumptions':'TEST constant demand'}))
            db.add(Record(kind='supply',key='TEST-A:'+sector,payload={'source_id':'TEST-SOURCE','source_record_id':source.id,
                'valid_until':(today+timedelta(days=valid_days)).isoformat(),'litres_per_day':80,'opening_storage_litres':200,
                'storage_capacity_litres':1000,'delivery_limit_litres_per_day':100,'assumptions':'TEST disjoint sector reserves; net operator allocations',
                'storage_partition_verified':confirmed,'net_supply_after_losses':confirmed}))
        db.commit()
    return client,headers,today


def test_supply_outlook_seven_days_enough_but_fifteen_days_short(setup):
    c,h,today=supply_fixture(setup)
    path='/api/v1/villages/TEST-A/supply-outlook'
    assert c.get(path).status_code==401
    result=c.get(path,headers=h['f']).json()
    seven,fifteen=result['outlooks']
    assert result['target']=='water_supply_sufficiency' and result['model_trained'] is False
    assert seven['enough'] is True and seven['closing_storage_litres']==240
    assert fifteen['enough'] is False and fifteen['shortage_litres']==400
    assert fifteen['first_shortage_date']==(today+timedelta(days=11)).isoformat()


def test_expiring_source_plan_cannot_support_fifteen_day_claim(setup):
    c,h,_=supply_fixture(setup,valid_days=10)
    seven,fifteen=c.get('/api/v1/villages/TEST-A/supply-outlook',headers=h['a']).json()['outlooks']
    assert seven['enough'] is True
    assert fifteen['enough'] is None and fifteen['verdict']=='insufficient_data'


def test_missing_sector_or_unreviewed_losses_and_storage_never_means_enough(setup):
    c,h,_=supply_fixture(setup,confirmed=False,sectors=('household',))
    result=c.get('/api/v1/villages/TEST-A/supply-outlook',headers=h['a']).json()
    assert all(r['enough'] is None and r['shortage_litres'] is None and len(r['missing_inputs'])>=3 for r in result['outlooks'])


def test_daily_pipe_delivery_does_not_require_storage_capacity_and_balance_reconciles():
    result=budget([100,100],[150,150],capacity=0)
    assert result['unmet_litres']==0
    assert [d['overflow_litres'] for d in result['days']]==[50,50]
    for d in result['days']:
        assert d['inflow_litres']==d['delivered_litres']+d['closing_litres']+d['overflow_litres']


def test_prediction_queue_respects_scope_and_keeps_reviewed_and_simulated_shortages_separate(setup, tmp_path, monkeypatch):
    from services.api.config import settings
    from services.api.supply_outlook import FIELD_REPORT_KIND
    from services.worker.village_supply_predictions import SNAPSHOT

    c, h, _ = supply_fixture(setup)
    with setup[1]() as db:
        db.get(Village, 'TEST-B').district = 'Other district'
        for key, level, version in [('TEST-A', 4, 1), ('TEST-A', 5, 2), ('TEST-B', 4, 1)]:
            db.add(Record(kind=FIELD_REPORT_KIND, key=key, version=version, payload={
                'priority_level': level, 'reported_on': '2026-01-01', 'note': 'Fixture',
                'source_url': 'https://fixture.test/field-report',
            }))
        db.commit()
    monkeypatch.setattr(settings, 'model_artifact_root', str(tmp_path))
    estimate = {'scenarios': {'tight_supply': {'7': 3, '15': 4}, 'lower_supply': {'7': 5, '15': 5}},
                'reference_date': '2025-12-31', 'household_basis': 'district_median'}
    (tmp_path/SNAPSHOT).write_text(json.dumps({'schema': 1, 'generated_at': '2026-01-01T00:00:00Z',
        'model_run': 'test-run', 'villages': {'TEST-A': estimate, 'TEST-B': estimate}}), encoding='utf-8')
    path = '/api/v1/supply-predictions'
    assert c.get(path).status_code == 401
    assert c.get(path, headers=h['f']).status_code == 403
    assert c.get(path+'?days=8', headers=h['a']).status_code == 422
    assert c.get(path+'?level=6', headers=h['a']).status_code == 422
    assert c.get(path+'?days=7&view=reviewed_shortage', headers=h['a']).json()['rows'] == []
    priority = c.get(path+'?days=7&level=5', headers=h['a']).json()
    assert priority['total'] == 1
    assert priority['rows'][0]['scenario_level'] == 3
    assert priority['rows'][0]['urgency_level'] == 5
    assert priority['counts']['urgency_level_counts']['5'] == 1
    assert priority['counts']['level_counts']['3'] == 1
    assert priority['district_summaries'][0]['field_priority_counts']['5'] == 1
    assert c.get(path+'?days=7&level=3', headers=h['a']).json()['rows'] == []
    result = c.get(path+'?days=15&scenario=lower_supply&view=reviewed_shortage', headers=h['a']).json()
    assert result['counts']['villages'] == 1
    assert result['counts']['reviewed_shortage'] == 1
    assert result['counts']['reviewed_shortfall_litres'] == 400
    assert result['counts']['level_counts'] == {'0': 0, '1': 0, '2': 0, '3': 0, '4': 0, '5': 1}
    assert result['district_summaries'] == [{'district': 'Test', **result['counts']}]
    assert [(row['id'], row['priority_level']) for row in result['field_reports']] == [('TEST-A', 5)]
    row, = result['rows']
    assert row['id'] == 'TEST-A' and row['scenario_level'] == 5
    assert row['reviewed']['shortage_litres'] == 400
    result = c.get(path+'?view=scenario_shortage&limit=1&offset=1', headers=h['s']).json()
    assert result['total'] == 2 and result['counts']['missing_reviewed_inputs'] == 1
    assert len(result['rows']) == 1
    filtered = c.get(path+'?days=15&scenario=lower_supply&district=Test&level=4', headers=h['s']).json()
    assert filtered['total'] == 0 and filtered['counts']['level_counts']['5'] == 1
    assert [row['district'] for row in filtered['district_summaries']] == ['Other district', 'Test']
    assert [row['id'] for row in filtered['field_reports']] == ['TEST-A']
    assert filtered['district_summaries'][0]['reviewed_shortfall_litres'] is None
    detail = c.get('/api/v1/villages/TEST-A/supply-outlook', headers=h['a']).json()
    assert detail['prototype']['scenarios'] == estimate['scenarios']
    assert detail['field_report']['priority_level'] == 5
    assert detail['outlooks'][1]['shortage_litres'] == 400
    assert c.get('/api/v1/villages/TEST-A/supply-outlook', headers=h['o2']).json()['prototype'] is None
    assert c.get('/api/v1/villages/TEST-A/supply-outlook', headers=h['o2']).json()['field_report'] is None
