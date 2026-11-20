"""Import dated field-report priorities into the configured database."""
from sqlalchemy import select

from services.api.db import Record, Session, Village
from services.api.supply_outlook import FIELD_REPORT_KIND

DHARASHIV = 'https://diodharashiv.blogspot.com/2026/10/blog-post_19.html'
MANGALWEDHA = ('https://timesofindia.indiatimes.com/city/kolhapur/'
               'maharashtras-water-crisis-deepens-two-thirds-of-govt-tankers-concentrated-in-just-three-districts/'
               'articleshow/134840603.cms')

REPORTS = [
    ('561682', 'Narangwadi', 'Dharashiv', '4243', 5, '2026-10-17', 'Two tankers reported.', DHARASHIV),
    ('561644', 'Sastur', 'Dharashiv', '4242', 5, '2026-10-17', 'One tanker reported.', DHARASHIV),
    ('555393', 'Ane', 'Pune', '4187', 5, '2026-10-29',
     'Tanker service reported after a regional scheme outage.',
     'https://urbanacres.in/ane-water-crisis-eases-as-tankers-arrive-after-45-day-cut/'),
    ('562375', 'Kasegaon', 'Solapur', '4249', 4, '2026-10-31',
     'Regional scheme outage reported.', 'https://www.esakal.com/pune/kasegaon-water-crisis'),
    ('562667', 'Nandeshwar', 'Solapur', '4252', 4, '2026-10-09',
     'Named in reporting on unreliable supply and limited household storage.', MANGALWEDHA),
    ('562661', 'Gonewadi', 'Solapur', '4252', 4, '2026-10-09',
     'Named in reporting on rural water shortages.', MANGALWEDHA),
    ('561416', 'Borkheda', 'Dharashiv', '4240', 4, '2026-10-17', 'One tanker reported.', DHARASHIV),
    ('561421', 'Nandurga', 'Dharashiv', '4240', 4, '2026-10-17', 'One tanker reported.', DHARASHIV),
    ('561726', 'Balsur', 'Dharashiv', '4243', 4, '2026-10-17', 'One tanker reported.', DHARASHIV),
]


def main():
    created = 0
    with Session.begin() as db:
        for key, name, district, taluka, level, reported_on, note, source_url in REPORTS:
            village = db.get(Village, key)
            if not village or (village.name, village.district, village.taluka) != (name, district, taluka):
                raise ValueError(f'Field report village does not match registry entry {key}')
            existing = db.scalar(select(Record.id).where(Record.kind == FIELD_REPORT_KIND, Record.key == key).limit(1))
            if existing is None:
                db.add(Record(kind=FIELD_REPORT_KIND, key=key, payload={
                    'priority_level': level, 'reported_on': reported_on, 'note': note, 'source_url': source_url,
                }))
                created += 1
    print(f'Field reports inserted: {created}. Already present: {len(REPORTS) - created}.')


if __name__ == '__main__':
    main()
