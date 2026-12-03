// 82-icons.ui.js -- icon registry (G.icons). Icons are inline SVG fragments
// on a 24 x 24 grid drawn with round 2px strokes in currentColor, so they
// follow the text colour of whatever contains them. UI LAYER.
//
// Icon sets (shell skins, docs/fusion/PLAN.md 4.2): the icons registered
// here form the set "stroke24", whose names are the names every module
// asks for. A shell skin may bring another set (G.icons.addSpec: its own
// viewBox, filled or stroked) with an alias table from stroke24 names to
// names in that set. G.icons.use(spec) makes a set the active one; el()
// then looks a name up in the active set (directly or through the aliases)
// and falls back to the other sets, so every name still draws.
(function () {
  'use strict';
  var G = globalThis.G;

  var NS = 'http://www.w3.org/2000/svg';
  var PLACEHOLDER = '<rect x="5" y="5" width="14" height="14" rx="2"/>';
  // set id -> {viewBox, stroke, defs}; stroke: draw with stroke="currentColor"
  var sets = { stroke24: { id: 'stroke24', viewBox: '0 0 24 24', stroke: true, defs: {} } };
  var setOrder = ['stroke24'], active = sets.stroke24;
  var defs = sets.stroke24.defs;
  // fwd: stroke24 name -> [names in other sets]; rev: other name -> [stroke24 names]
  var fwd = {}, rev = {};
  function push(map, k, v) { (map[k] || (map[k] = [])).indexOf(v) < 0 && map[k].push(v); }
  function ensureSet(id, o) {
    var s = sets[id];
    if (!s) {
      o = o || {};
      var stroke = o.stroke !== undefined ? !!o.stroke : !/^color/.test(id);
      var grid = /(\d+)$/.exec(id), vb = o.viewBox || (grid ? '0 0 ' + grid[1] + ' ' + grid[1] : '0 0 24 24');
      s = sets[id] = { id: id, viewBox: vb, stroke: stroke, defs: {} };
      setOrder.push(id);
    } else if (o) {
      if (o.viewBox) s.viewBox = o.viewBox;
      if (o.stroke !== undefined) s.stroke = !!o.stroke;
    }
    return s;
  }
  /** The set and markup that draw a name: active set first (name, then aliases), then the others. */
  function resolve(name) {
    if (active.defs[name] !== undefined) return { set: active, svg: active.defs[name] };
    var cands = [name].concat(fwd[name] || [], rev[name] || []), i, j, s;
    for (i = -1; i < setOrder.length; i++) {
      s = i < 0 ? active : sets[setOrder[i]];
      if (i >= 0 && s === active) continue;
      for (j = 0; j < cands.length; j++) if (s.defs[cands[j]] !== undefined) return { set: s, svg: s.defs[cands[j]] };
    }
    return null;
  }
  var IC = G.icons = {
    /**
     * Register an icon.
     * @param {string} name
     * @param {string} svg  inner SVG markup for a 24 x 24 viewBox. Shapes are
     *        stroked, not filled, by default; add fill='currentColor' to fill.
     * @param {string} [set] icon set (default 'stroke24')
     */
    register: function (name, svg, set) { (set ? ensureSet(set).defs : defs)[name] = svg; },
    /** True when the name draws in some set (not as the placeholder). */
    has: function (name) { return !!resolve(name); },
    /** Names of the stroke24 set (the names modules ask for). */
    names: function () { return Object.keys(defs); },
    /** Names drawn natively by one set. */
    setNames: function (set) { return sets[set] ? Object.keys(sets[set].defs) : []; },
    /** Id of the active set. */
    active: function () { return active.id; },
    /** Ids of the known sets. */
    sets: function () { return setOrder.slice(); },
    /** Which set draws a name now, and under which of its names ({set, native}) or null. */
    lookup: function (name) {
      var r = resolve(name);
      if (!r) return null;
      for (var k in r.set.defs) if (r.set.defs[k] === r.svg) return { set: r.set.id, native: k };
      return { set: r.set.id, native: name };
    },
    /**
     * Add an icon set from a shell skin: {set, svg: {name: markup}, alias:
     * {stroke24Name: nameInSet}, viewBox, stroke}. A set whose id starts with
     * 'color' is filled by default, any other stroked; a trailing number is
     * the grid size ('color20' -> viewBox 0 0 20 20).
     */
    addSpec: function (spec) {
      if (!spec || !spec.set) return;
      var s = ensureSet(spec.set, spec);
      if (spec.svg) for (var n in spec.svg) s.defs[n] = spec.svg[n];
      if (spec.alias) for (var a in spec.alias) { push(fwd, a, spec.alias[a]); push(rev, spec.alias[a], a); }
    },
    /** Make a set the active one (spec as for addSpec, or a set id). */
    use: function (spec) {
      if (typeof spec === 'string') spec = { set: spec };
      if (!spec || !spec.set) spec = { set: 'stroke24' };
      IC.addSpec(spec);
      active = sets[spec.set];
    },
    /** New <svg> element for the icon (a placeholder square if unknown). */
    el: function (name, size) {
      var r = resolve(name), set = r ? r.set : active;
      var s = document.createElementNS(NS, 'svg');
      s.setAttribute('viewBox', set.viewBox);
      s.setAttribute('width', size || 18);
      s.setAttribute('height', size || 18);
      s.setAttribute('class', 'icon');
      if (set.stroke) {
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'currentColor');
        s.setAttribute('stroke-width', '2');
        s.setAttribute('stroke-linecap', 'round');
        s.setAttribute('stroke-linejoin', 'round');
      }
      s.innerHTML = r ? r.svg : PLACEHOLDER;
      return s;
    },
  };
  var r = IC.register;

  // system
  r('menu', '<path d="M4 7h16M4 12h16M4 17h16"/>');
  r('save', '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>');
  r('load', '<path d="M3 6h6l2 2.5h10V19H3z"/>');
  r('gear', '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.900M16.5 16.5l1.9 1.900M5.6 18.400l1.9-1.900M16.5 7.5l1.9-1.9"/>');
  r('close', '<path d="M6 6l12 12M18 6L6 18"/>');
  r('check', '<path d="M5 12.5l4.5 4.5L19 7.5"/>');
  r('plus', '<path d="M12 5v14M5 12h14"/>');
  r('minus', '<path d="M5 12h14"/>');
  r('info', '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.4v.3"/>');
  r('warn', '<path d="M12 3.5L21.5 20h-19zM12 10v4.5M12 17.4v.3"/>');
  r('pencil', '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>');
  r('trash', '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>');
  r('up', '<path d="M12 19V5M6 11l6-6 6 6"/>');
  r('down', '<path d="M12 5v14M6 13l6 6 6-6"/>');
  r('left', '<path d="M19 12H5M11 6l-6 6 6 6"/>');
  r('right', '<path d="M5 12h14M13 6l6 6-6 6"/>');
  r('chevDown', '<path d="M6 9l6 6 6-6"/>');
  r('chevUp', '<path d="M6 15l6-6 6 6"/>');
  r('bug', '<path d="M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM8 12H4M16 12h4M8 16l-3 2.5M16 16l3 2.5M8 8.5L5.5 6M16 8.5L18.5 6M12 9v10"/>');
  r('lock', '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.500v2.500"/>');
  r('cube', '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12L4 7.5M12 12v9"/>');
  // time and view
  r('pause', '<path d="M8.5 5v14M15.5 5v14" stroke-width="3"/>');
  r('play', '<path d="M8 5l11 7-11 7z" fill="currentColor"/>');
  r('fast', '<path d="M4 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor"/>');
  r('zoomIn', '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3M8.5 11h5M11 8.5v5"/>');
  r('zoomOut', '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3M8.5 11h5"/>');
  r('rotCW', '<path d="M19 12a7 7 0 1 1-2.3-5.2"/><path d="M19 4v4.5h-4.5"/>');
  r('rotCCW', '<path d="M5 12a7 7 0 1 0 2.3-5.2"/><path d="M5 4v4.5h4.5"/>');
  r('eye', '<path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>');
  r('grid', '<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>');
  r('globe', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.5 3.5 3.5 14.5 0 18M12 3c-3.5 3.5-3.5 14.5 0 18"/>');
  r('target', '<circle cx="12" cy="12" r="6"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>');
  r('map', '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>');
  r('calendar', '<path d="M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4"/>');
  r('sound', '<path d="M4 10v4h3.5L12 18V6l-4.5 4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>');
  r('mute', '<path d="M4 10v4h3.5L12 18V6l-4.5 4zM16 9.5l5 5M21 9.5l-5 5"/>');
  r('music', '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>');
  // park and money
  r('coin', '<circle cx="12" cy="12" r="8.5"/><path d="M12 6.800v10.400M14.6 9.6c-.5-.9-1.4-1.4-2.6-1.4-1.5 0-2.5.8-2.5 1.9 0 2.7 5.2 1.2 5.2 4.1 0 1.2-1.1 2-2.7 2-1.3 0-2.3-.5-2.8-1.5"/>');
  r('chart', '<path d="M4 4v16h16M7 15l4-5 3 3 5-7"/>');
  r('bank', '<path d="M3 9l9-5 9 5zM5.5 9v9M10 9v9M14 9v9M18.5 9v9M3 20h18"/>');
  r('ticket', '<path d="M3 8h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14.5 8v10"/>');
  r('park', '<path d="M4 21V9M20 21V9M4 9c3-4.5 13-4.5 16 0M4 13.500h16M12 5.600V2.500l3.5 1.300L12 5.2"/>');
  r('star', '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>');
  r('trophy', '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5c0 3 1.5 4.5 3.5 4.500M16 6h3c0 3-1.5 4.5-3.5 4.500M12 13v4M8.5 20h7M10 17h4v3h-4z"/>');
  r('bell', '<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 21.5h4"/>');
  r('megaphone', '<path d="M4 10v4h3l8 4V6l-8 4zM18 9.5a4 4 0 0 1 0 5M7.5 14l1 5H11l-1-4.5"/>');
  r('flask', '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.400a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9"/>');
  r('land', '<path d="M6 21V4M6 5h11l-2.5 3.5L17 12H6M3 21h18"/>');
  r('door', '<path d="M6 21V4h12v17M3 21h18M14.5 12.400v.3"/>');
  // weather
  r('sun', '<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.800M16.9 16.900l1.8 1.800M5.3 18.700l1.8-1.800M16.9 7.100l1.8-1.8"/>');
  r('cloud', '<path d="M7 18a4.5 4.5 0 0 1 .5-9 6 6 0 0 1 11.5 1.700A3.7 3.7 0 0 1 18 18z"/>');
  r('rain', '<path d="M7 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.5 1.500A3.3 3.3 0 0 1 17.5 15zM8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3"/>');
  // people
  r('guest', '<circle cx="12" cy="7" r="3"/><path d="M6 21v-3a6 6 0 0 1 12 0v3"/>');
  r('guests', '<circle cx="9" cy="8" r="2.8"/><path d="M3.5 20v-2a5.5 5.5 0 0 1 11 0v2"/><circle cx="17" cy="9" r="2.2"/><path d="M16.5 13.600a4.5 4.5 0 0 1 4 4.400v2"/>');
  r('staff', '<circle cx="12" cy="9" r="3"/><path d="M8 7h8l-1-3H9zM6 21v-2.5a6 6 0 0 1 12 0V21"/>');
  r('wrench', '<path d="M20 7.500a4.5 4.5 0 0 1-6.2 4.200L7 18.500A1.8 1.8 0 0 1 4.5 16l6.8-6.800A4.5 4.5 0 0 1 16.5 4L14 6.500l1 2.5 2.5 1z"/>');
  r('broom', '<path d="M19 3l-8 9M8.5 10.500l5 5-2.5 5.500H4.500l1-6zM6.5 17.500l3 3"/>');
  r('shield', '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>');
  r('smile', '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.500c1 1.4 2.2 2 3.5 2s2.5-.6 3.5-2M9 9.400v.4M15 9.400v.4"/>');
  r('heart', '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>');
  // building
  r('ride', '<circle cx="12" cy="10" r="7"/><path d="M12 3v14M5 10h14M7 5l10 10M17 5L7 15M9 21l3-11 3 11M7 21h10"/>');
  r('coaster', '<path d="M2 18c4 0 4-11 8-11s4 8 7 8 3-4 5-4"/><path d="M6 18v-3.5M10 18V7M14 18v-4.5M18 18v-3M2 21h20"/>');
  r('shop', '<path d="M4 10l1.5-5h13l1.5 5M5 10.500V20h14v-9.500M4 10c.3 2 3.4 2 4 0 .6 2 3.4 2 4 0 .6 2 3.4 2 4 0 .6 2 3.7 2 4 0M10 20v-5h4v5"/>');
  r('food', '<path d="M6 8h12l-1.5 12h-9zM5 8h14M12 8l2-5h3"/>');
  r('path', '<path d="M8 21l2.5-18M16 21L13.5 3M12 5v2.5M12 10.5v3M12 16.5v3"/>');
  r('queue', '<circle cx="6" cy="7" r="2"/><circle cx="12" cy="7" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 11v6M12 11v6M18 11v6M3 20h18"/>');
  r('terrain', '<path d="M2 19l7-11 4 6 2.5-3.5L22 19z"/>');
  r('water', '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>');
  r('tree', '<path d="M12 3l6 8h-3.5l4 6h-13l4-6H6zM12 17v4"/>');
  r('fence', '<path d="M5 20V8l2-2 2 2v12M15 20V8l2-2 2 2v12M9 11h6M9 16h6M3 11h2M3 16h2M19 11h2M19 16h2"/>');
  r('bulldoze', '<path d="M3 17h10V9H7l-4 5zM13 12h4l4 5v2h-8M6 20h9M17 9V5"/>');
  r('bench', '<path d="M4 11h16M4 14.5h16M6 14.5V19M18 14.5V19M5 11V7M19 11V7"/>');
  r('lamp', '<path d="M12 21V9M9 21h6M8.5 9h7L14 4h-4z"/>');
  r('restroom', '<circle cx="8" cy="5" r="2"/><circle cx="16" cy="5" r="2"/><path d="M8 9v11M5.5 13.5L8 9l2.5 4.5M16 9v11M13.5 9h5l-1 6h-3z"/>');
  r('firstaid', '<path d="M4 7h16v13H4zM9 7V4h6v3M12 10.5v6M9 13.5h6"/>');

  // Shell skins registered before this file (79-shell-skin.ui.js and its
  // skins) bring their sets now; the active skin's set becomes active.
  if (G.shellSkin) {
    G.shellSkin.each(function (def) { if (def.icons) IC.addSpec(def.icons); });
    IC.use(G.shellSkin.def().icons || 'stroke24');
  }
})();
