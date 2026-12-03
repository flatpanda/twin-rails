/* Content registry: one place where every feature module registers its
 * buildable / unlockable definitions (ride types, shop types, scenery pieces,
 * path styles, ...), so that modules written independently can discover each
 * other's content without load-order coupling.
 *
 *   G.content.register('ride', { id: 'carousel', nameKey: 'ride.type.carousel',
 *                                research: { category: 'gentle', tier: 1 }, ... });
 *   G.content.get('ride', 'carousel') -> def | null
 *   G.content.list('ride')            -> defs in registration order (do not mutate)
 *   G.content.kinds()                 -> ['ride', 'scenery', ...]
 *   G.content.available(kind, id)     -> may the player build it right now?
 *
 * A def needs `id` (unique within its kind) and `nameKey` (i18n key). The
 * optional `research: { category, tier }` marks it as something the research
 * module can invent: tier 0 or no `research` field means available from the
 * start; higher tiers are invented later, lower tiers first. `available`
 * defers to the research module when it is present (G.research.isAvailable),
 * otherwise everything is available.
 */
(function () {
  'use strict';
  var G = globalThis.G;

  var byKind = {};   // kind -> { list: [], map: {} }

  function bucket(kind) {
    return byKind[kind] || (byKind[kind] = { list: [], map: {} });
  }

  G.content = {
    register: function (kind, def) {
      if (!def || typeof def.id !== 'string') throw new Error('content.register: def.id required');
      var b = bucket(kind);
      if (b.map[def.id]) {
        // Re-registration replaces in place (keeps order); useful for hot reload.
        b.list[b.list.indexOf(b.map[def.id])] = def;
      } else {
        b.list.push(def);
      }
      b.map[def.id] = def;
      def.kind = def.kind || kind;
      return def;
    },
    get: function (kind, id) {
      var b = byKind[kind];
      return (b && b.map[id]) || null;
    },
    list: function (kind) {
      var b = byKind[kind];
      return b ? b.list : [];
    },
    kinds: function () { return Object.keys(byKind); },
    available: function (kind, id) {
      if (G.research && G.research.isAvailable) return !!G.research.isAvailable(kind, id);
      return true;
    },
  };
})();
