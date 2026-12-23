/* Shared Pixa search logic (Category A): ES5-compatible for macOS, iOS 12+, iPhone and Web. */
(function(root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.pixaSearch = api;
})(typeof window !== 'undefined' ? window : this, function() {
  'use strict';

  var ALLOWED_KINDS = { movie: true, tv: true, person: true };

  function normalizeQuery(raw) {
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  }

  function normalizeKeyText(raw) {
    return normalizeQuery(raw).toLowerCase();
  }

  function classifyKind(item, fallbackKind) {
    var k = item && item.media_type ? String(item.media_type).toLowerCase() : '';
    if (!ALLOWED_KINDS[k] && fallbackKind && ALLOWED_KINDS[String(fallbackKind).toLowerCase()]) {
      k = String(fallbackKind).toLowerCase();
    }
    return ALLOWED_KINDS[k] ? k : '';
  }

  function cacheKey(kind, query, page) {
    return String(kind || 'multi').toLowerCase() + '|' + normalizeKeyText(query) + '|' + (Number(page) || 1);
  }

  function createCache(options) {
    var opts = options || {};
    var maxEntries = opts.maxEntries > 0 ? opts.maxEntries : 40;
    var ttlMs = opts.ttlMs > 0 ? opts.ttlMs : 120000;
    var nowFn = typeof opts.now === 'function' ? opts.now : function() { return Date.now(); };
    var entries = Object.create(null);
    var order = [];

    function touch(key) {
      var idx = order.indexOf(key);
      if (idx >= 0) order.splice(idx, 1);
      order.push(key);
    }

    function remove(key) {
      delete entries[key];
      var idx = order.indexOf(key);
      if (idx >= 0) order.splice(idx, 1);
    }

    return {
      get: function(key) {
        var entry = entries[key];
        if (!entry) return null;
        if (nowFn() - entry.at > ttlMs) {
          remove(key);
          return null;
        }
        touch(key);
        return entry.value;
      },
      set: function(key, value) {
        if (!key) return;
        entries[key] = { value: value, at: nowFn() };
        touch(key);
        while (order.length > maxEntries) {
          var oldest = order.shift();
          delete entries[oldest];
        }
      },
      clear: function() {
        entries = Object.create(null);
        order = [];
      },
      size: function() {
        return order.length;
      }
    };
  }

  function createController() {
    var serial = 0;
    var inFlightKey = '';
    return {
      next: function(key) {
        serial += 1;
        inFlightKey = String(key || '');
        return { serial: serial, key: inFlightKey };
      },
      cancel: function() {
        serial += 1;
        inFlightKey = '';
        return serial;
      },
      isCurrent: function(token) {
        return !!(token && token.serial === serial);
      },
      isDuplicate: function(key) {
        return !!inFlightKey && inFlightKey === String(key || '');
      },
      complete: function(token) {
        if (token && token.serial === serial) inFlightKey = '';
      },
      currentSerial: function() {
        return serial;
      }
    };
  }

  function titleOf(item) {
    return normalizeQuery(item && (item.title || item.name || ''));
  }

  function yearOf(item, kind) {
    var date = kind === 'tv' ? (item && item.first_air_date) : (item && item.release_date);
    if (!date || typeof date !== 'string') return '';
    var match = /^(\d{4})/.exec(date);
    return match ? match[1] : '';
  }

  function formatMeta(item, kind) {
    var resolved = classifyKind(item, kind);
    var badge = resolved === 'tv' ? 'TV' : resolved === 'person' ? 'Person' : 'Movie';
    var year = resolved === 'person' ? '' : yearOf(item, resolved);
    var rating = '';
    if (resolved !== 'person' && item && Number(item.vote_average) > 0 && Number(item.vote_count) > 0) {
      rating = Number(item.vote_average).toFixed(1);
    }
    var department = resolved === 'person' && item && item.known_for_department ? String(item.known_for_department) : '';
    var parts = [badge];
    if (year) parts.push(year);
    if (rating) parts.push('★ ' + rating);
    if (department) parts.push(department);
    return {
      kind: resolved || 'movie',
      badge: badge,
      year: year,
      rating: rating,
      department: department,
      subtitle: parts.slice(1).join(' · '),
      text: parts.join(' · ')
    };
  }

  function scoreResult(item, normalizedQuery, kind) {
    var score = 0;
    var q = normalizeKeyText(normalizedQuery);
    var t = normalizeKeyText(titleOf(item));
    if (q && t) {
      if (t === q) score += 1000;
      else if (t.indexOf(q) === 0) score += 450;
      else if ((' ' + t).indexOf(' ' + q) >= 0) score += 220;
      else if (t.indexOf(q) >= 0) score += 120;
    }
    var hasArt = kind === 'person' ? !!(item && item.profile_path) : !!(item && item.poster_path);
    if (hasArt) score += 40;
    var pop = Math.max(0, Number(item && item.popularity) || 0);
    var votes = Math.max(0, Number(item && item.vote_count) || 0);
    // Log-weighted tie-breaker so exact niche titles remain ahead of unrelated hits.
    score += Math.min(80, Math.log(1 + pop) * 10);
    score += Math.min(50, Math.log(1 + votes) * 5);
    return score;
  }

  function rankResults(rows, query, kindFilter) {
    if (!Array.isArray(rows)) return [];
    var seen = Object.create(null);
    var normalized = [];
    for (var i = 0; i < rows.length; i++) {
      var raw = rows[i];
      if (!raw || raw.id == null) continue;
      var kind = classifyKind(raw, kindFilter !== 'multi' ? kindFilter : '');
      if (!kind) continue;
      if (kindFilter && kindFilter !== 'multi' && kind !== kindFilter) continue;
      var dedupeKey = kind + ':' + raw.id;
      if (seen[dedupeKey]) continue;
      seen[dedupeKey] = true;
      var item = raw;
      if (raw.media_type !== kind) {
        item = {};
        for (var prop in raw) {
          if (Object.prototype.hasOwnProperty.call(raw, prop)) item[prop] = raw[prop];
        }
        item.media_type = kind;
      }
      normalized.push({
        item: item,
        index: i,
        score: scoreResult(item, query, kind)
      });
    }
    normalized.sort(function(a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.index - b.index;
    });
    return normalized.map(function(entry) { return entry.item; });
  }

  function nextIndex(current, key, total, columns) {
    if (!total || total <= 0) return -1;
    var cols = Math.max(1, Number(columns) || 1);
    var pos = Number(current);
    if (!isFinite(pos) || pos < 0) pos = 0;
    if (pos >= total) pos = total - 1;
    if (key === 'ArrowRight') return Math.min(total - 1, pos + 1);
    if (key === 'ArrowLeft') return Math.max(0, pos - 1);
    if (key === 'ArrowDown') return Math.min(total - 1, pos + cols);
    if (key === 'ArrowUp') return pos - cols >= 0 ? pos - cols : -1;
    if (key === 'Home') return 0;
    if (key === 'End') return total - 1;
    return pos;
  }

  return {
    normalizeQuery: normalizeQuery,
    classifyKind: classifyKind,
    cacheKey: cacheKey,
    createCache: createCache,
    createController: createController,
    formatMeta: formatMeta,
    rankResults: rankResults,
    nextIndex: nextIndex
  };
});
