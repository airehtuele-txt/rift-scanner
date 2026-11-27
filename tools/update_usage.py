#!/usr/bin/env python3
"""Refresh usage.json with BoundRift play rates (current set window + the one before).

Run by the GitHub workflow in .github/workflows/update.yml. It only rewrites usage.json
when both downloads look sane, so a failed or odd download never breaks the app.

Usage: python3 tools/update_usage.py [path/to/usage.json] [base_url]
"""
import datetime
import json
import sys
import urllib.parse
import urllib.request

PATH = sys.argv[1] if len(sys.argv) > 1 else 'usage.json'
BASE = sys.argv[2] if len(sys.argv) > 2 else 'https://boundrift.com/api/stats/cards'
# Set windows in release order. Used only when usage.json is missing or unreadable.
ORDER = ['Origins', 'Spiritforged', 'Unleashed', 'Vendetta', 'Radiance']


def get(set_name=None):
    url = BASE + ('?set=' + urllib.parse.quote(set_name) if set_name else '')
    req = urllib.request.Request(url, headers={
        'User-Agent': 'rift-scanner-play-rates/1.0 (weekly refresh for a personal card scanner)',
        'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    cards = data.get('cards')
    if not isinstance(cards, list) or not cards or not data.get('setName') or not (data.get('totalDecks') or 0) > 0:
        raise SystemExit(f'Unexpected response from {url}: keys {sorted(data)[:8]}')
    slim = [{'cardId': str(c['cardId']).lower(), 'playRatePct': c['playRatePct']}
            for c in cards if c.get('cardId') and (c.get('playRatePct') or 0) > 0]
    return {'setName': data['setName'], 'totalDecks': data['totalDecks'], 'cards': slim}


def main():
    try:
        with open(PATH) as f:
            old = json.load(f)
    except (OSError, ValueError):
        old = {}
    cur = get()
    old_cur = (old.get('cur') or {}).get('setName')
    old_prev = (old.get('prev') or {}).get('setName')
    if old_cur and old_cur != cur['setName']:
        prev_name = old_cur            # a new set started: last week's "current" is now the one before
    elif old_prev and old_prev != cur['setName']:
        prev_name = old_prev
    elif cur['setName'] in ORDER and ORDER.index(cur['setName']) > 0:
        prev_name = ORDER[ORDER.index(cur['setName']) - 1]
    else:
        prev_name = None
    prev = None
    if prev_name:
        try:
            prev = get(prev_name)
            if prev['setName'] != prev_name:
                print(f'Asked for {prev_name}, got {prev["setName"]}; skipping the older window')
                prev = None
        except Exception as e:  # keep the current window even if the older one fails
            print(f'Older window ({prev_name}) failed: {e}')
    new = {'source': BASE, 'fetched': datetime.date.today().isoformat(), 'cur': cur, 'prev': prev}
    if {k: old.get(k) for k in ('cur', 'prev')} == {'cur': cur, 'prev': prev}:
        print('Play rates unchanged; leaving usage.json alone')
        return
    with open(PATH, 'w') as f:
        json.dump(new, f, separators=(',', ':'))
    print(f"Updated: {cur['setName']} ({cur['totalDecks']} decks, {len(cur['cards'])} cards)"
          + (f", {prev['setName']} ({prev['totalDecks']} decks, {len(prev['cards'])} cards)" if prev else ', no older window'))


if __name__ == '__main__':
    main()
