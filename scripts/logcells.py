"""Season Tracker Log cells (Jan 1 2027). The jobs used to send every cell as text, and Sheets' COUNTIFS and AVERAGEIFS skip
numbers stored as text, so the Summary tab's win % ranges and CLV averages left out about half the picks.

rows(values)   full A:V rows -> the same rows with Model %, Vegas %, totals and CLV as numbers
data(updates)  batchUpdate entries ({'range': 'Log!T12', 'values': [[..]]}) -> the same, by column letter
"""
import re

NUM = {7, 8, 14, 15, 16, 19}      # H I O P Q T (0-based)


def cell(i, v):
    if i in NUM and isinstance(v, str) and re.fullmatch(r'[+-]?\d+(\.\d+)?', v.strip()):
        x = float(v); return int(x) if x == int(x) else x
    return v


def rows(values):
    return [[cell(i, v) for i, v in enumerate(r)] for r in values]


def data(updates):
    out = []
    for u in updates:
        c = re.match(r"^'?Log'?!([A-Z])\d", u['range']); s = ord(c.group(1)) - 65 if c else 99
        out.append(dict(u, values=[[cell(s + i, v) for i, v in enumerate(r)] for r in u['values']]))
    return out


if __name__ == '__main__':
    assert rows([['NBA|1', 'NBA', '2026-27', '2026-12-01', 'A', 'B', 'A', '64.8', '70', '', 'A 1–B 2', '✓', 'A -3.5', '✓', '220.5', '', '201', 'Over', '✗', '-1.5', '✗', 's']])[0][7:] == \
        [64.8, 70, '', 'A 1–B 2', '✓', 'A -3.5', '✓', 220.5, '', 201, 'Over', '✗', -1.5, '✗', 's']
    assert data([{'range': 'Log!T12', 'values': [['0.5']]}, {'range': 'Log!U12', 'values': [['=']]}, {'range': 'Log!A3:W3', 'values': [['k'] * 7 + ['55', '']]}]) == \
        [{'range': 'Log!T12', 'values': [[.5]]}, {'range': 'Log!U12', 'values': [['=']]}, {'range': 'Log!A3:W3', 'values': [['k'] * 7 + [55, '']]}]
    print('logcells ok')
