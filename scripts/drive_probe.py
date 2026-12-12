"""One-off check (workflow 'Drive Probe'): which Drive folders and sheets the dashboard's service account can read,
to see what the NFL / NCAA football / Season Tracker jobs could do from GitHub Actions. Prints counts and names only."""
import os, json
from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession
S = AuthorizedSession(service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GOOGLE_SA_JSON']), scopes=['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/spreadsheets.readonly']))
FOLDERS = {'NFL weekly picks': '1tMDXXQCmn09oB-xTy6r4bbZYFbQoN4DK', 'NFL scripts': '1gQfHq7PGykw4b6qNyLY-NFHfZEM6MVar',
           'NFL model folder': '1QuzlzT45nOF1cOKCzFFiDAqJJA9n01Ox', 'NFL weekly reports': '1uJ6EGqy7Fb5aUid_00_AdTlSsdbrfxXZ',
           'NCAA weekly picks': '1hXyrZWt0QIPmmdXjPdoHDe5MYlghgqt_', 'NCAA scripts': '1iwyJB3FGrwlnXjjyGumx-eTHkZh48mbn',
           'NCAA model files': '10BV3urulJ_KV2E0FfVsaBTbaUj8XzjxC', 'NCAA weekly reports': '1chsc7-SQD3F6jALH4QczTZxp6g_SSS8u',
           'CLV Tracker': '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0', 'MLB daily picks': '1hcBhJsNAe0mm3QOCxSduk8gXFksoeefs'}
for name, fid in FOLDERS.items():
    r = S.get('https://www.googleapis.com/drive/v3/files', params={'q': f"'{fid}' in parents and trashed=false", 'pageSize': 1000,
              'fields': 'files(name,mimeType,createdTime)', 'orderBy': 'createdTime desc', 'supportsAllDrives': 'true', 'includeItemsFromAllDrives': 'true'})
    if not r.ok:
        print(f'{name}: NO ACCESS ({r.status_code})'); continue
    fs = r.json().get('files', [])
    print(f'{name}: {len(fs)} files; newest: ' + ' | '.join(f["name"] for f in fs[:6]))
r = S.get('https://sheets.googleapis.com/v4/spreadsheets/1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao/values/Log!A1:V3')
print('Season Tracker Log:', 'readable' if r.ok else f'NO ACCESS ({r.status_code})', (r.json().get('values') or [[]])[0][:6] if r.ok else '')
r = S.get('https://sheets.googleapis.com/v4/spreadsheets/1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao/values/Log!A:B')
if r.ok:
    import collections
    v = r.json().get('values', [])
    print('Log rows:', len(v), dict(collections.Counter((x[0].split('|')[0] if x else '') for x in v[1:])))

# --- file formats for the NFL / NCAA tracker sync (headers + first rows only) ---
import csv, io, sys
if '--formats' in sys.argv:
    def sheet(fid, n=3):
        r = S.get(f'https://sheets.googleapis.com/v4/spreadsheets/{fid}/values/A1:AZ{n}'); return r.json().get('values', []) if r.ok else f'ERR {r.status_code}'
    def csvf(fid, n=3):
        r = S.get(f'https://www.googleapis.com/drive/v3/files/{fid}', params={'alt': 'media'})
        return list(csv.reader(io.StringIO(r.content.decode('utf-8-sig'))))[:n] if r.ok else f'ERR {r.status_code}'
    for name, fid, kind in (('NFL Week 13 Results', '1ZIkSiF5Gyb14IBcRzc5H4vEJ2f4doyJSU2sv_BAxD-M', 's'), ('NFL Week 13 Picks', '1qVTqGijB1fqbsnhRVKF8UcWupysEIz7Jn5H2Lo8inbQ', 's'),
                            ('CFB Week 15 Results data', '1KUH89LATLqg4e5_LL1TMr36pX4nYUOK_', 'c'), ('CFB Week 15 Picks', '1JJhmqd-sYNwnDY7FYyT5690qfumGbV5Ri_1ftdwRTEY', 's'),
                            ('NFL Week 13 Report data', '1QDwfXPyquo62-58vTz4EjguGX4N2syTa', 'c'), ('NCAA Week 15 Report data', '1s_LgEL-RUlqN5g9jVbtzAcrRAc0mGHPX', 'c'),
                            ('NFL CLV Results Wed', '1Jqi1KFhUlUmmNLEdoKJUVe7XqeLdyXSF', 'c'), ('NCAAF CLV Results', '1cG_igBKosdiUD7FzCf9Jss6Sg86Buvvx', 'c')):
        print(f'== {name}'); [print('   ', row) for row in (sheet(fid) if kind == 's' else csvf(fid))]
    r = S.get('https://sheets.googleapis.com/v4/spreadsheets/1EZUyTMkSO98ZEse6VXqXLCoAlNa8GXXiZ48s-j_aGao/values/Log!A:V')
    v = r.json().get('values', [])
    for lg in ('NFL|', 'NCAA|'):
        rows = [x for x in v if x and x[0].startswith(lg)]
        print(f'== Log {lg} last 3 rows of {len(rows)}'); [print('   ', x) for x in rows[-3:]]
