// Shared-account library changes are stored inside Stremio Lab's WebKit sandbox.
(function () {
    function scope(body) {
        if (!body || body.collection !== 'libraryItem' || typeof body.authKey !== 'string' || !body.authKey) return null;
        return 'labLibrary:' + body.authKey;
    }

    function read(key) {
        var rows = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(rows) ? rows : [];
    }

    function merge(remote, local) {
        var rows = new Map();
        remote.concat(local).forEach(function (item) {
            if (item && typeof item._id === 'string') rows.set(item._id, item);
        });
        return Array.from(rows.values());
    }

    window.labLibrary = {
        put: function (body) {
            var key = scope(body);
            if (!key || !Array.isArray(body.changes)) return false;
            localStorage.setItem(key, JSON.stringify(merge(read(key), body.changes)));
            return true;
        },
        get: function (body, result) {
            var key = scope(body);
            if (!key || !Array.isArray(result)) return result;
            var rows = read(key);
            if (Array.isArray(body.ids) && body.ids.length)
                rows = rows.filter(function (item) { return body.ids.indexOf(item._id) !== -1; });
            return merge(result, rows);
        }
    };
})();
