const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
      grant usage on schema auth to authenticated;`);
    await db.exec(readFileSync('pi/supabase.sql','utf8'));
    await db.exec("set role authenticated; set request.jwt.claim.sub='10000000-0000-4000-8000-000000000001'");
    const push=async rows => (await db.query('select public.pi_push($1,$2::jsonb) as result',
      ['pi-local-v1',JSON.stringify(rows)])).rows[0].result;
    const first={record_id:'tt123',revision:0,payload:{_id:'tt123',removed:false,state:{timeOffset:3000}}};
    const initial=(await push([first]))[0];
    assert.ok(initial.revision>0);
    const stale=(await push([first]))[0];
    assert.equal(stale.conflict,true);
    const second={...first,revision:initial.revision,payload:{_id:'tt123',removed:true,state:{timeOffset:1000}}};
    const updated=(await push([second]))[0];
    assert.ok(updated.revision>initial.revision);
    assert.equal(updated.payload.removed,true);
    assert.equal(updated.payload.state.timeOffset,1000);
    assert.equal((await push([{...second,revision:updated.revision}]))[0].revision,updated.revision);
    await db.exec("set request.jwt.claim.sub='20000000-0000-4000-8000-000000000002'");
    assert.equal((await db.query('select record_id from public.pi_records')).rows.length,0);
    const separate=(await push([first]))[0];
    assert.ok(separate.revision>updated.revision);
    assert.deepEqual((await db.query('select payload from public.pi_records')).rows,[{payload:first.payload}]);
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query('select record_id from public.pi_records'));
    await assert.rejects(push([first]));
    console.log('PostgreSQL fixture passed owner isolation, anonymous rejection, conflict revisions, retry idempotence and membership tombstones.');
  } finally { await db.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
