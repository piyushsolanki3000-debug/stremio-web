"""Exercise the SQL used by the native journal against an isolated SQLite DB."""
import json
import re
import sqlite3
from pathlib import Path
from uuid import uuid4

source = Path(__file__).with_name("ipad-journal-store.inc").read_text()

def literal(pattern):
    match = re.search(pattern, source, flags=re.DOTALL)
    return ''.join(re.findall(r'"([^"]*)"', match.group(1)))

schema = literal(r'if \(!SQL\(db,(.*?)\)\) return nil;')
merge = literal(r':\s*("INSERT OR REPLACE.*?);')
select = literal(r':\s*("SELECT json FROM viewing_journal WHERE deleted=0.*?);')
ack = literal(r'const char \*query=ack\?("UPDATE.*?"):')
db = sqlite3.connect(":memory:")
db.executescript("PRAGMA user_version=2; CREATE TABLE library(id TEXT PRIMARY KEY, json TEXT);"
                 "INSERT INTO library VALUES ('tt1','own data');")
db.executescript(schema)

def put(row, dirty=True):
    deleted = int(row.get("deleted", False))
    db.execute(merge, (row["id"], row["session"], row["stamp"], deleted, dirty,
                       json.dumps(row), row["id"], deleted, deleted, row["stamp"]))

def visible():
    return [json.loads(value) for value, in db.execute(select, (0,))]

first, second = str(uuid4()), str(uuid4())
events = [dict(id=str(uuid4()), session=first, stamp=i, episode=i) for i in range(1, 6)]
for row in events:
    put(row)
    put(row, False)
rewatch = dict(id=str(uuid4()), session=second, stamp=7, episode=1)
put(rewatch)
assert len(visible()) == 6
put(dict(events[0], deleted=True, stamp=8))
put(dict(events[0], stamp=500), False)
assert len(visible()) == 5
put(dict(id=first, session=first, deleted=True, stamp=9))
put(dict(events[1], stamp=501), False)
assert visible() == [rewatch]
db.execute(ack, (rewatch["id"], 6))
assert db.execute("SELECT dirty FROM viewing_journal WHERE id=?", (rewatch["id"],)).fetchone() == (1,)
db.execute(ack, (rewatch["id"], 7))
assert db.execute("SELECT dirty FROM viewing_journal WHERE id=?", (rewatch["id"],)).fetchone() == (0,)
assert db.execute("SELECT json FROM library").fetchone() == ("own data",)
assert db.execute("PRAGMA user_version").fetchone() == (2,)
print("Native journal SQL: duplicate, rewatch, event/session tombstones, stale delivery and acknowledgement passed.")

# Count distinct records through the native UI's existing page size.
large_session = str(uuid4())
for stamp in range(1000, 2201):
    put(dict(id=str(uuid4()), session=large_session, stamp=stamp))
pages = [json.loads(payload) for offset in range(0, 1320, 120)
         for payload, in db.execute(select, (offset,))]
assert len(pages) == 1202
assert len({row["id"] for row in pages}) == len(pages)
assert all(a["stamp"] > b["stamp"] for a, b in zip(pages, pages[1:]))
print("Native journal SQL: 1,202 visible events through 11 pages without truncation.")
