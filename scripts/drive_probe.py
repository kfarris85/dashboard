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
