const assert = require('node:assert/strict');
const search = require('../pi/search-core.js');

// 1. Query normalization and cache keys
assert.equal(search.normalizeQuery('  Dune:   Part  Two \n'), 'Dune: Part Two');
assert.equal(search.normalizeQuery(null), '');
assert.equal(search.cacheKey('multi', '  Blade   Runner ', 2), 'multi|blade runner|2');

// 2. Bounded TTL cache prevents duplicate lookups and evicts LRU entries
let clock = 1000;
const cache = search.createCache({ maxEntries: 2, ttlMs: 5000, now: () => clock });
cache.set('k1', { results: [1] });
cache.set('k2', { results: [2] });
assert.deepEqual(cache.get('k1'), { results: [1] }); // touches k1
cache.set('k3', { results: [3] }); // evicts k2
assert.equal(cache.get('k2'), null);
assert.deepEqual(cache.get('k1'), { results: [1] });
assert.equal(cache.size(), 2);
clock += 6000;
assert.equal(cache.get('k1'), null);

// 3. Stale-response cancellation and duplicate in-flight detection
const ctrl = search.createController();
const t1 = ctrl.next('multi|bat|1');
assert.equal(ctrl.isDuplicate('multi|bat|1'), true);
assert.equal(ctrl.isCurrent(t1), true);
const t2 = ctrl.next('multi|batman|1');
assert.equal(ctrl.isCurrent(t1), false);
assert.equal(ctrl.isCurrent(t2), true);
ctrl.complete(t1); // stale completion must not clear active key
assert.equal(ctrl.isDuplicate('multi|batman|1'), true);
ctrl.complete(t2);
assert.equal(ctrl.isDuplicate('multi|batman|1'), false);
ctrl.cancel();
assert.equal(ctrl.isCurrent(t2), false);

// 4. Kind classification and metadata formatting
assert.equal(search.classifyKind({ media_type: 'TV' }), 'tv');
assert.equal(search.classifyKind({}, 'movie'), 'movie');
assert.equal(search.classifyKind({ media_type: 'collection' }), '');
const movieMeta = search.formatMeta({ media_type: 'movie', release_date: '2024-03-01', vote_average: 8.34, vote_count: 1200 }, 'multi');
assert.equal(movieMeta.badge, 'Movie');
assert.equal(movieMeta.year, '2024');
assert.equal(movieMeta.rating, '8.3');
assert.equal(movieMeta.text, 'Movie · 2024 · ★ 8.3');
const personMeta = search.formatMeta({ media_type: 'person', known_for_department: 'Directing' }, 'multi');
assert.equal(personMeta.text, 'Person · Directing');

// 5. Ranking, exact-match priority, filtering and deduplication
const ranked = search.rankResults([
  { id: 10, media_type: 'movie', title: 'Super Popular Unrelated', poster_path: '/p.jpg', popularity: 999, vote_count: 9000 },
  { id: 20, media_type: 'movie', title: 'Heatwave', poster_path: '/h.jpg', popularity: 30, vote_count: 200 },
  { id: 30, media_type: 'movie', title: 'Heat', poster_path: '/heat.jpg', popularity: 12, vote_count: 50 },
  { id: 30, media_type: 'movie', title: 'Heat', poster_path: '/heat.jpg', popularity: 12, vote_count: 50 },
  { id: 40, media_type: 'person', name: 'Heat Person', profile_path: '/person.jpg', popularity: 5 },
  { id: 50, media_type: 'collection', name: 'Heat Collection' }
], 'heat', 'multi');
assert.deepEqual(ranked.map(r => `${r.media_type}:${r.id}`), ['movie:30', 'movie:20', 'person:40', 'movie:10']);
assert.deepEqual(search.rankResults(ranked, 'heat', 'tv'), []);

// 6. Keyboard grid navigation math
assert.equal(search.nextIndex(0, 'ArrowRight', 6, 3), 1);
assert.equal(search.nextIndex(5, 'ArrowRight', 6, 3), 5);
assert.equal(search.nextIndex(0, 'ArrowDown', 6, 3), 3);
assert.equal(search.nextIndex(1, 'ArrowUp', 6, 3), -1);
assert.equal(search.nextIndex(4, 'ArrowUp', 6, 3), 1);
assert.equal(search.nextIndex(2, 'Home', 6, 3), 0);
assert.equal(search.nextIndex(2, 'End', 6, 3), 5);
assert.equal(search.nextIndex(0, 'ArrowDown', 0, 3), -1);

console.log('Shared search core: normalization, bounded TTL cache, stale rejection, metadata, ranking, dedupe and grid navigation passed.');
