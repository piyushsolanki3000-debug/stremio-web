/* Pixa v0.7.1 Build 2 — macOS Search UI & Keyboard Navigation (Category B).
 * Uses shared window.pixaSearch (Category A) for caching, stale rejection, ranking and grid math. */
(function() {
  'use strict';

  var searchCore = window.pixaSearch;
  if (!searchCore) return;

  var cache = searchCore.createCache({ maxEntries: 40, ttlMs: 120000 });
  var controller = searchCore.createController();
  var activeKey = '';
  var lastInputValue = '';

  function setStatus(status, state, text) {
    if (!status) return;
    status.textContent = '';
    if (state) status.setAttribute('data-state', state);
    else status.removeAttribute('data-state');
    if (state === 'loading') status.setAttribute('aria-busy', 'true');
    else status.removeAttribute('aria-busy');
    if (text) status.textContent = text;
  }

  function appendMeta(card, item, kind) {
    var info = searchCore.formatMeta(item, kind);
    // Person cards already display .piSearchPersonName from piSearchPoster.
    if (kind !== 'person') {
      var titleEl = document.createElement('span');
      titleEl.className = 'pixaSearchTitle';
      titleEl.textContent = item.title || item.name || 'Title';
      card.appendChild(titleEl);
    }
    var meta = document.createElement('span');
    meta.className = 'pixaSearchMeta';
    var badge = document.createElement('span');
    badge.className = 'pixaKindBadge';
    badge.setAttribute('data-kind', info.kind);
    badge.textContent = info.badge;
    meta.appendChild(badge);
    if (info.subtitle) {
      var extra = document.createElement('span');
      extra.textContent = info.subtitle;
      meta.appendChild(extra);
    }
    card.appendChild(meta);
    card.setAttribute('aria-label', (item.title || item.name || 'Title') + ', ' + info.text);
  }

  function renderEmpty(out, query, kindFilter) {
    var box = document.createElement('div');
    box.className = 'pixaSearchEmpty';
    var heading = document.createElement('strong');
    heading.textContent = 'No matches for "' + query + '"';
    box.appendChild(heading);
    var hint = document.createElement('span');
    hint.textContent = kindFilter === 'multi'
      ? 'Check spelling or try a shorter title, actor, or director name.'
      : 'Try switching to All categories or checking your spelling.';
    box.appendChild(hint);
    out.appendChild(box);
  }

  function estimateColumns(grid) {
    if (!grid) return 1;
    var cards = grid.querySelectorAll('.piSearchPoster');
    if (cards.length < 2) return 1;
    var firstTop = cards[0].getBoundingClientRect().top;
    var count = 0;
    for (var i = 0; i < cards.length; i++) {
      if (Math.abs(cards[i].getBoundingClientRect().top - firstTop) < 8) count++;
      else break;
    }
    return Math.max(1, count);
  }

  function ensureHint() {
    var panel = el('homeSearchPanel');
    if (!panel || panel.querySelector('.pixaSearchHint')) return;
    var tools = panel.querySelector('.v73tools');
    if (!tools) return;
    var hint = document.createElement('p');
    hint.className = 'pixaSearchHint';
    hint.textContent = 'Press ⌘K or / to search · Arrow keys to browse · Esc to clear or exit';
    tools.parentNode.insertBefore(hint, tools.nextSibling);
  }

  function executeSearch(options) {
    var opts = options || {};
    var input = el('homeSearch');
    var out = el('homeSearchResults');
    var status = el('homeSearchStatus');
    var kindSelect = el('searchKind');
    var closeBtn = el('homeSearchClose');
    if (!input || !out || !status || !kindSelect) return;

    var q = searchCore.normalizeQuery(input.value);
    var kindFilter = kindSelect.value || 'multi';
    var keyBase = searchCore.cacheKey(kindFilter, q, 1);
    if (!opts.force && q && q.length >= 2 && keyBase === activeKey && controller.isDuplicate(keyBase)) {
      return;
    }

    piMacCancelSearch();
    controller.cancel();
    if (typeof drawGlobalRecent === 'function') drawGlobalRecent();
    if (closeBtn) closeBtn.style.visibility = q ? 'visible' : 'hidden';

    if (!q) {
      activeKey = '';
      out.textContent = '';
      setStatus(status, '', '');
      var trending = el('searchTrending');
      if (trending) trending.click();
      return;
    }
    if (q.length < 2) {
      activeKey = '';
      out.textContent = '';
      setStatus(status, '', 'Type at least two characters to search.');
      return;
    }
    if (!tmdbKey()) {
      activeKey = '';
      out.textContent = '';
      setStatus(status, 'error', 'Add your TMDB API key in Settings to search.');
      return;
    }

    var serial = ++homeSearchSerial;
    var path = 'search/' + kindFilter + '?include_adult=false&query=' + encodeURIComponent(q);
    var page = 0;
    var seen = Object.create(null);
    var grid = null;
    var totalRendered = 0;
    activeKey = keyBase;
    out.textContent = '';

    function appendPage() {
      var nextPage = page + 1;
      var pageKey = searchCore.cacheKey(kindFilter, q, nextPage);
      var token = controller.next(pageKey);

      function handlePayload(err, payload) {
        if (serial !== homeSearchSerial || !controller.isCurrent(token)) return;
        controller.complete(token);
        if (err) {
          setStatus(status, 'error', 'Search unavailable. Check your connection and try again.');
          var retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'pixaSearchRetry';
          retry.textContent = 'Retry';
          retry.onclick = function() {
            if (page === 0) executeSearch({ force: true });
            else appendPage();
          };
          status.appendChild(retry);
          return;
        }
        var rawRows = payload && Array.isArray(payload.results) ? payload.results : [];
        var ranked = searchCore.rankResults(rawRows, q, kindFilter);
        page = nextPage;
        if (!grid) {
          grid = node('div', '', out);
          grid.className = 'liteTrendingGrid';
        }
        var added = 0;
        ranked.forEach(function(item) {
          var kind = searchCore.classifyKind(item, kindFilter !== 'multi' ? kindFilter : '');
          if (!kind) return;
          var dedupeKey = kind + ':' + item.id;
          if (seen[dedupeKey]) return;
          seen[dedupeKey] = true;
          added++;
          totalRendered++;

          var card = node('button', '', grid);
          card.type = 'button';
          var url = tmdbImage(kind === 'person' ? item.profile_path : item.poster_path, 'w185');
          piSearchPoster(card, item, kind);
          appendMeta(card, item, kind);
          card.onclick = function() {
            rememberGlobal(q);
            if (kind === 'person') {
              actorProfile({ name: item.name, tmdbId: item.id, image: { medium: url } }, el('homeSearchPanel'));
              return;
            }
            card.disabled = true;
            tmdb(kind + '/' + item.id + '/external_ids', function(extErr, ext) {
              card.disabled = false;
              if (serial !== homeSearchSerial) return;
              if (extErr || !ext || !ext.imdb_id) {
                setStatus(status, 'error', 'No Stremio title identifier available for this result.');
                return;
              }
              detail({ id: ext.imdb_id, type: kind === 'tv' ? 'series' : 'movie', name: item.title || item.name, poster: url });
            });
          };
        });

        if (totalRendered === 0 && page === 1) {
          setStatus(status, '', '0 results');
          renderEmpty(out, q, kindFilter);
        } else {
          setStatus(status, '', totalRendered + (totalRendered === 1 ? ' result' : ' results') + ' · Select a title or use arrow keys');
        }

        if (page < Math.min(Number(payload && payload.total_pages) || 1, 500) && (added > 0 || rawRows.length > 0)) {
          var more = node('button', 'Load more results', out);
          more.type = 'button';
          more.className = 'piMacMoreSearch';
          more.onclick = function() {
            more.remove();
            appendPage();
          };
        }
      }

      if (!opts.force) {
        var cached = cache.get(pageKey);
        if (cached) {
          handlePayload(null, cached);
          return;
        }
      }

      setStatus(status, 'loading', nextPage === 1 ? 'Searching…' : 'Loading more results…');
      piMacRequestSearch(path, nextPage, function(err, data) {
        if (!err && data && Array.isArray(data.results)) cache.set(pageKey, data);
        handlePayload(err, data);
      });
    }

    appendPage();
  }

  // Override runHomeSearch so all existing callers (segments, recent searches, smoke tests) reuse it.
  runHomeSearch = function() { executeSearch(); };
  window.runHomeSearch = runHomeSearch;

  // Wire debounced input, guarded recent history, and Esc / ArrowDown UX on #homeSearch.
  var input = el('homeSearch');
  if (input) {
    input.oninput = function() {
      var val = searchCore.normalizeQuery(input.value);
      if (val === lastInputValue) return;
      lastInputValue = val;
      piMacCancelSearch();
      clearTimeout(homeSearchTimer);
      homeSearchSerial++;
      controller.cancel();
      homeSearchTimer = setTimeout(function() { executeSearch(); }, val ? 280 : 0);
    };
    input.onkeydown = function(event) {
      if (event.key === 'Enter' || event.keyCode === 13) {
        clearTimeout(homeSearchTimer);
        var q = searchCore.normalizeQuery(input.value);
        if (q.length >= 2) rememberGlobal(q);
        executeSearch({ force: false });
        return;
      }
      if (event.key === 'ArrowDown' || event.keyCode === 40) {
        var first = document.querySelector('#homeSearchResults .piSearchPoster');
        if (first) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (event.key === 'Escape' || event.keyCode === 27) {
        event.preventDefault();
        if (searchCore.normalizeQuery(input.value)) {
          input.value = '';
          lastInputValue = '';
          executeSearch({ force: true });
          input.focus();
        } else {
          el('homeNav').click();
        }
      }
    };
  }

  var closeBtn = el('homeSearchClose');
  if (closeBtn) {
    closeBtn.onclick = function() {
      input.value = '';
      lastInputValue = '';
      executeSearch({ force: true });
      input.focus();
    };
  }

  // Grid keyboard navigation inside #homeSearchResults
  var resultsHost = el('homeSearchResults');
  if (resultsHost) {
    resultsHost.addEventListener('keydown', function(event) {
      var keys = { ArrowLeft: true, ArrowRight: true, ArrowUp: true, ArrowDown: true, Home: true, End: true };
      if (event.key === 'Escape') {
        event.preventDefault();
        if (input) input.focus();
        return;
      }
      if (!keys[event.key]) return;
      var target = event.target && event.target.closest ? event.target.closest('.piSearchPoster') : null;
      if (!target) return;
      var grid = target.closest('.liteTrendingGrid');
      if (!grid) return;
      var cards = Array.prototype.slice.call(grid.querySelectorAll('.piSearchPoster'));
      var idx = cards.indexOf(target);
      if (idx < 0) return;
      event.preventDefault();
      var next = searchCore.nextIndex(idx, event.key, cards.length, estimateColumns(grid));
      if (next < 0) {
        if (input) input.focus();
      } else if (cards[next]) {
        cards[next].focus();
      }
    });
  }

  // Cmd+K or "/" focuses Search globally when not editing a field or watching video.
  document.addEventListener('keydown', function(event) {
    if (event.defaultPrevented || event.isComposing) return;
    if (!el('player').hidden) return;
    var inField = event.target && event.target.closest && event.target.closest('input,textarea,select,[contenteditable]');
    var cmdK = event.metaKey && !event.altKey && !event.shiftKey && !event.ctrlKey && event.key.toLowerCase() === 'k';
    var slash = !inField && !event.metaKey && !event.ctrlKey && !event.altKey && event.key === '/';
    if (!cmdK && !slash) return;
    event.preventDefault();
    el('homeSearchToggle').click();
    if (input) input.focus();
  });

  // Expose light test hook without disturbing existing window.piMacTest.
  window.pixaMacSearchCache = cache;
  ensureHint();
})();
