import json
from datetime import datetime, timezone
from unittest.mock import patch

import chain_calendar_status as calendar
import state_builder as s


SUNDAY = datetime(2026, 11, 29, 21, 7, tzinfo=timezone.utc).timestamp()
ALL_DAY = {'timezone': 'America/New_York', 'weekdays': list(range(7)),
           'start_hour': 0, 'end_hour': 24}


def test_shared_calendar_sunday_and_overnight():
    assert calendar.opening({}, SUNDAY) is None
    assert calendar.opening({'research_calendar': ALL_DAY}, SUNDAY) is not None
    overnight = dict(ALL_DAY, weekdays=[5], start_hour=22, end_hour=3)
    sunday_early = datetime(2026, 11, 29, 7, tzinfo=timezone.utc).timestamp()
    assert calendar.opening({'research_calendar': overnight}, sunday_early) is not None


def status(tmp_path, result, calendar_value=ALL_DAY):
    manifests, state = tmp_path/'manifests', tmp_path/'state'
    manifests.mkdir(); (state/'kalshi').mkdir(parents=True)
    (manifests/'kalshi.enabled').touch()
    (manifests/'kalshi.chain.json').write_text(json.dumps({'research_calendar': calendar_value}))
    (state/'kalshi/pass_result.json').write_text(json.dumps(result))
    with patch.object(s, 'CHAIN_DIR', manifests), patch.object(s, 'CHAIN', state), \
         patch.object(s, 'HOME', tmp_path), patch.object(s.time, 'time', return_value=SUNDAY), \
         patch.object(s, 'armed_names', return_value=['kalshi']):
        return s.idle_status({'alive': False}, {'name': 'kalshi'})


def test_failed_pass_and_waiting_child_cannot_be_hidden_as_sunday_idle(tmp_path):
    r = status(tmp_path, {'status':'failed', 'retry_at':SUNDAY+600,
                          'stages':[{'status':'waiting'}]})
    assert r['status'] == 'failed' and r['ok'] is False
    assert 'bounded retry' in r['why']


def test_due_failed_pass_reports_retry_due(tmp_path):
    r = status(tmp_path, {'status':'failed', 'retry_at':SUNDAY-1})
    assert r['status'] == 'failed' and 'retry due' in r['why']


def test_closed_calendar_does_not_erase_last_failure(tmp_path):
    r = status(tmp_path, {'status':'failed'}, dict(ALL_DAY, weekdays=[0]))
    assert r['ok'] is False and 'calendar closed' in r['why']


def test_successfully_waiting_pass_keeps_its_review_time(tmp_path):
    r = status(tmp_path, {'status':'waiting', 'retry_at':SUNDAY+600})
    assert r['ok'] is True and 'scheduled review' in r['why']
