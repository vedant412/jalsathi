"""Seed 24 labeled sample complaints and licensed reference photo links."""
import hashlib
from urllib.parse import quote
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import func, select

from services.api.db import (
    COMPLAINT_REFERENCE_PHOTO_KIND, SAMPLE_COMPLAINT_REPORTER, Complaint, Event, Record, Session, Village,
)

DISTRICTS = {
    'Satara': 4, 'Pune': 3, 'Solapur': 2, 'Beed': 1, 'Dharashiv': 1, 'Jalna': 1,
    'Chhatrapati Sambhajinagar': 1, 'Ahilyanagar': 1, 'Nashik': 1, 'Sangli': 1, 'Kolhapur': 1,
    'Nandurbar': 1, 'Palghar': 1, 'Raigad': 1, 'Amravati': 1, 'Nagpur': 1, 'Yavatmal': 1, 'Wardha': 1,
}


def photo(file, title, creator, path, license_code, version):
    file = quote(file, safe='')
    return {
        'title': title, 'creator': creator,
        'image_url': f'https://upload.wikimedia.org/wikipedia/commons/{path}/{file}',
        'source_url': f'https://commons.wikimedia.org/wiki/File:{file}',
        'license': f'CC {license_code.upper()} {version}',
        'license_url': f'https://creativecommons.org/licenses/{license_code}/{version}/',
    }


WELL = photo('Village_water_well_in_India.jpg', 'Village water well', 'Brindha sakthivel', 'c/c3', 'by-sa', '4.0')
TOWER = photo('पाण्याची_टाकी.jpg', 'Water tower in Margasani', 'मिनल रणखांबे', 'd/d3', 'by-sa', '4.0')
TANKER = photo('WaterTruck.JPG', 'Water tanker in Kolhapur', 'Arne Hückelheim', '2/25', 'by-sa', '3.0')
CANAL = photo('This_canal_leaves_from_Khindsi_Lake,_Ramtek,_India._-_panoramio.jpg',
              'Canal from Khindsi Lake', 'Kailash Mohankar', 'f/f7', 'by', '3.0')

CASES = [
    ('shortage', 'The public well runs low before the evening collection window.', WELL),
    ('interruption', 'The elevated tank has stopped filling ahead of the morning supply cycle.', TOWER),
    ('leakage', 'Water is pooling beside the main after the distribution valve opens.', TOWER),
    ('irrigation', 'Flow drops before reaching farms at the tail of the canal.', CANAL),
    ('shortage', 'The scheduled tanker did not reach the designated collection point.', TANKER),
    ('interruption', 'The pump stops repeatedly during the morning supply window.', WELL),
    ('other', 'Water from the shared collection point looks cloudy after recent rains.', WELL),
    ('leakage', 'The standpost continues to discharge after the tap is closed.', TOWER),
    ('irrigation', 'Silt is obstructing the entrance to a field watercourse.', CANAL),
    ('shortage', 'Households at the far end of the main report very low flow.', TOWER),
    ('interruption', 'The tanker collection point changed without notice.', TANKER),
    ('leakage', 'The storage tank overflow continues after the tank fills.', TOWER),
    ('shortage', 'The hand pump needs repeated priming and produces little water.', WELL),
    ('irrigation', 'The canal gate did not open for the scheduled irrigation turn.', CANAL),
    ('interruption', 'Supply has resumed on the main road but the upper lane has no flow.', TOWER),
    ('other', 'The collection platform drains poorly and needs inspection.', WELL),
    ('shortage', 'The tanker supply ran out before the second collection group arrived.', TANKER),
    ('leakage', 'A feeder pipe joint is leaking near the storage compound.', TOWER),
    ('irrigation', 'A break in the field channel is diverting water away from the downstream plot.', CANAL),
    ('interruption', 'A power interruption stopped pumping to the shared storage tank.', TOWER),
    ('shortage', 'The draw point is usable only in the early morning because the well level falls.', WELL),
    ('other', 'A broken lid leaves the common water collection point exposed to debris.', WELL),
    ('interruption', 'The tanker route has resumed but the last stop is still missing from the schedule.', TANKER),
    ('leakage', 'Water is seeping from the roadside distribution line during supply hours.', TOWER),
]


def main():
    added = 0
    with Session.begin() as db:
        ranked = select(
            Village.id, Village.name, Village.district, Village.jurisdiction,
            func.row_number().over(partition_by=Village.district, order_by=(Village.name, Village.id)).label('position'),
        ).where(Village.district.in_(DISTRICTS)).subquery()
        villages = [row for row in db.execute(select(ranked).where(ranked.c.position <= 4)
                                             .order_by(ranked.c.district, ranked.c.position))
                    if row.position <= DISTRICTS[row.district]]
        if len(villages) != len(CASES):
            raise ValueError('The official registry does not contain all required sample locations.')
        ids = {row.id: str(uuid5(NAMESPACE_URL, f'jalsathi:sample-complaints:v1:{row.id}')) for row in villages}
        existing = set(db.scalars(select(Complaint.id).where(Complaint.id.in_(ids.values()))))
        for index, (village, (category, issue, reference)) in enumerate(zip(villages, CASES)):
            key = ids[village.id]
            if key in existing:
                continue
            description = f'Sample report · {village.name}, {village.district}. {issue}'
            accepted = index % 2 == 0
            db.add(Complaint(
                id=key, reporter_id=SAMPLE_COMPLAINT_REPORTER, idempotency_key=f'water-sample-v1:{village.id}',
                request_hash=hashlib.sha256(description.encode()).hexdigest(), channel='app',
                original=description, description=description, category=category, village_id=village.id,
                jurisdiction=village.jurisdiction, review_status='accepted' if accepted else 'submitted',
                service_status='pending_acknowledgement', publishable=accepted,
                admin_note='Synthetic complaint for dashboard walkthrough.',
            ))
            db.add(Event(complaint_id=key, actor_id=SAMPLE_COMPLAINT_REPORTER, kind='submitted',
                         note='Sample report added for dashboard walkthrough.'))
            if accepted:
                db.add(Event(complaint_id=key, actor_id=SAMPLE_COMPLAINT_REPORTER, kind='review:accepted',
                             note='Sample report placed in the district queue.'))
            db.add(Record(kind=COMPLAINT_REFERENCE_PHOTO_KIND, key=key, payload=reference))
            added += 1
    print(f'Inserted {added} sample complaints with photos. Already present: {len(CASES) - added}.')


if __name__ == '__main__':
    main()
