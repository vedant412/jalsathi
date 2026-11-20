"""Backtest and forecast weekly district counts from checked Maharashtra tanker reports."""
import argparse
import json
import math
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from xgboost import XGBRegressor

HISTORY = Path('data/water/district-tanker-history.json')
OUTPUT = Path('artifacts/district-tanker')
WEEK = timedelta(days=7)
FEATURES = ['reported_villages', 'change_from_prior_week', 'season_sin', 'season_cos']


def read_history(path):
    data = json.loads(path.read_text(encoding='utf-8'))
    districts = data['districts']
    reports = {}
    if len(districts) != 34 or len(set(districts)) != 34:
        raise ValueError('Expected 34 distinct reporting districts')
    for row in data['reports']:
        day = date.fromisoformat(row['report_date'])
        current, previous = row['villages_served'], row['previous_villages_served']
        if day in reports or any(len(values) != len(districts) for values in (current, previous)):
            raise ValueError(f'Invalid district grid for report {day}')
        if any(type(value) is not int or value < 0 for value in current + previous):
            raise ValueError(f'Invalid village count in report {day}')
        if (sum(current), sum(previous)) != (row['state_total'], row['previous_state_total']):
            raise ValueError(f'State totals do not reconcile for report {day}')
        reports[day] = row
    return districts, reports


def features(day, row):
    angle = math.tau * (day.timetuple().tm_yday - 1) / 365.25
    return [[current, current - previous, math.sin(angle), math.cos(angle)]
            for current, previous in zip(row['villages_served'], row['previous_villages_served'])]


def fit(examples):
    matrix = np.concatenate([x for _, x, _ in examples])
    changes = np.concatenate([y - x[:, 0] for _, x, y in examples])
    model = XGBRegressor(n_estimators=100, max_depth=2, learning_rate=.05, min_child_weight=10,
                         reg_lambda=10, random_state=1729, n_jobs=4)
    model.fit(matrix, changes)
    return model


def predict(model, matrix):
    return np.maximum(0, np.rint(matrix[:, 0] + model.predict(matrix))).astype(int)


def metrics(actual, forecast):
    errors = np.abs(actual - forecast)
    active = actual > 0
    return {
        'district_mae_villages': float(errors.mean()),
        'statewide_mae_villages': float(np.abs(actual.sum(axis=1) - forecast.sum(axis=1)).mean()),
        'active_district_mae_villages': float(errors[active].mean()) if active.any() else None,
        'active_district_weeks': int(active.sum()),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--history', type=Path, default=HISTORY)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args(argv)
    districts, reports = read_history(args.history)
    # Use only pairs seven days apart whose overlapping village counts match.
    # The feature row contains only values printed in the issue-date report.
    examples = [(day, np.array(features(day, row)), np.array(reports[day+WEEK]['villages_served']))
                for day, row in sorted(reports.items())
                if day+WEEK in reports and row['villages_served'] == reports[day+WEEK]['previous_villages_served']]
    holdout_size = max(6, math.ceil(len(examples) * .2))
    if len(examples) - holdout_size < 13:
        raise SystemExit(f'Need more checked adjacent reports before fitting. Found {len(examples)} eligible report pairs.')
    validation = examples[-holdout_size:]
    training = [entry for entry in examples if entry[0]+WEEK < validation[0][0]]
    if len(training) < 12:
        raise SystemExit('Fewer than 12 training pairs remain after separating the test dates.')
    model = fit(training)
    actual = np.stack([y for _, _, y in validation])
    previous = np.stack([x[:, 0] for _, x, _ in validation])
    forecasts = np.stack([predict(model, x) for _, x, _ in validation])
    baseline, candidate = metrics(actual, previous), metrics(actual, forecasts)
    selected = ('xgboost' if candidate['district_mae_villages'] < baseline['district_mae_villages']
                else 'carry_forward')

    model = fit(examples)
    latest = max(reports)
    row = reports[latest]
    estimates = predict(model, np.array(features(latest, row)))
    forecast = estimates.tolist() if selected == 'xgboost' else row['villages_served']
    output = {
        'target': 'Villages reported as receiving tanker water in the next weekly district report',
        'basis': 'Maharashtra Water Supply and Sanitation Department weekly reports',
        'reports': len(reports), 'districts': len(districts), 'report_pairs': len(examples),
        'training_pairs': len(training), 'validation_pairs': len(validation),
        'first_report_date': min(reports).isoformat(),
        'validation_target_from': (validation[0][0]+WEEK).isoformat(),
        'validation_target_through': (validation[-1][0]+WEEK).isoformat(),
        'features': FEATURES,
        'candidate': candidate, 'carry_forward': baseline, 'selected': selected,
        'latest_report_date': latest.isoformat(), 'target_report_date': (latest+WEEK).isoformat(),
        'latest_source_url': row['source_url'],
        'latest_total': row['state_total'], 'forecast_total': sum(forecast),
        'rows': [{'district': district, 'latest_reported': observed, 'forecast': predicted}
                 for district, observed, predicted in zip(districts, row['villages_served'], forecast)],
    }
    args.output.mkdir(parents=True, exist_ok=True)
    model.save_model(args.output/'candidate.ubj')
    (args.output/'forecast.json').write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({k: v for k, v in output.items() if k != 'rows'}, indent=2))


if __name__ == '__main__':
    main()
