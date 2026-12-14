const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
    const stored = new Map();
    const outbound = [];
    const page = {
        XMLHttpRequest: function () {},
        localStorage: {
            getItem: key => stored.get(key),
            setItem: (key, value) => stored.set(key, value),
        },
        webkit: { messageHandlers: { stremioAPI: { postMessage: value => outbound.push(value) } } },
        setTimeout,
    };
    page.window = page;
    vm.createContext(page);
    for (const script of ['native/lab/library-overlay.js', 'native/account-bridge.js'])
        vm.runInContext(fs.readFileSync(script, 'utf8'), page);
    const request = (path, body) => new Promise((resolve, reject) => {
        const xhr = new page.XMLHttpRequest();
        xhr.open('POST', 'https://api.strem.io/api/' + path, true);
        xhr.onload = () => resolve(JSON.parse(xhr.responseText));
        xhr.onerror = reject;
        xhr.send(JSON.stringify(body));
    });
    const identity = { authKey: 'lab-account', collection: 'libraryItem' };
    const local = { _id: 'title', state: { timeOffset: 120000 } };
    assert.deepEqual(await request('datastorePut', { ...identity, changes: [local] }), { result: true });
    assert.equal(outbound.length, 0);
    const read = request('datastoreGet', identity);
    assert.equal(outbound.length, 1);
    page.__nativeReply(outbound[0].id, 200, JSON.stringify({result: [{ _id: 'title' }, { _id: 'shared' }]}), '');
    assert.deepEqual(await read, { result: [local, { _id: 'shared' }] });
    const secondAccount = request('datastoreGet', { ...identity, authKey: 'other-account' });
    page.__nativeReply(outbound[1].id, 200, '{"result":[]}', '');
    assert.deepEqual(await secondAccount, { result: [] });
    console.log('Lab library writes stay local and overlays are isolated by account');
})().catch(error => { console.error(error); process.exitCode = 1; });
