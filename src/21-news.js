// 21-news.js -- message queue (G.news). The UI shows a ticker and a history
// list. Items store i18n keys, never rendered text, so they re-translate
// when the language changes. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;
  var MAX_ITEMS = 150;

  // state.news = {items: [{id, kind, key, params, focus, day, month, year, tick}], nextId}
  G.news = {
    /**
     * Post a message.
     * @param {object} m
     * @param {string} [m.kind]   'info' | 'good' | 'bad' | 'award' | 'research' | 'guest' | 'ride'
     * @param {string} m.key      i18n key
     * @param {object} [m.params] placeholder values (plain data)
     * @param {object} [m.focus]  where "locate" should go: {x, y, z} world
     *        position, or {kind, id} resolved through G.news.registerFocus
     * @returns {object} the stored item
     */
    post: function (m) {
      var n = G.state.news, c = G.state.clock;
      var item = {
        id: n.nextId++, kind: m.kind || 'info', key: m.key, params: m.params || null, focus: m.focus || null,
        day: c.day, month: c.month, year: c.year, tick: c.tick,
      };
      n.items.push(item);
      if (n.items.length > MAX_ITEMS) n.items.splice(0, n.items.length - MAX_ITEMS);
      G.events.emit('news', item);
      return item;
    },
    /** All stored items, oldest first. */
    items: function () { return G.state.news.items; },
    /** Localised text of an item. */
    text: function (item) { return G.t(item.key, item.params); },
    focusResolvers: {},
    /** Resolve {kind, id} focus targets: fn(focus) -> {x, y, z} | null. */
    registerFocus: function (kind, fn) { G.news.focusResolvers[kind] = fn; },
    /** World position of an item's focus, or null. */
    locate: function (item) {
      var f = item && item.focus;
      if (!f) return null;
      if (f.kind && G.news.focusResolvers[f.kind]) return G.news.focusResolvers[f.kind](f);
      if (f.x !== undefined) return f;
      return null;
    },
  };

  G.registerModule({
    name: 'news',
    init: function (state) { state.news = { items: [], nextId: 1 }; },
    load: function (state) { if (!state.news) this.init(state); },
  });
})();
