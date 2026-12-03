// 79-shell-skin.ui.js -- shell skins (G.shellSkin): the look of the chrome
// around the world view -- stylesheet tokens and rules, icon set, chart
// palette, window accents, HUD layout class, fonts and the title logo --
// switchable at runtime without a reload (docs/fusion/PLAN.md 4.2). The art
// of the world itself is the other, independent axis (G.skins, 72-skins).
// UI LAYER.
//
// A skin:
//   G.shellSkin.register(id, {
//     label,        i18n key of its name ('skin.shell.<id>')
//     css,          stylesheet text, every rule scoped under html[data-skin=<id>];
//                   it overrides the tokens of src/style.css and, where its
//                   structure differs, the rules
//     icons,        { set: 'stroke24' | 'color20' | ..., svg: {name: markup},
//                     alias: {nameOfStroke24: nameInThisSet}, viewBox, stroke }
//                   (see G.icons.addSpec in 82-icons.ui.js)
//     chart,        canvas palette of W.chart: { bg, ink, grid, axis, tipBg, tipInk,
//                     series: [colours], muted, year, rule, dot }; missing keys
//                     come from the modern skin
//     window,       { accent: 'title' | 'stripe' | 'none' }: how a window def's
//                   `accent` colour is shown (the derived --wc* / --wb* vars are
//                   always set on the window, see Win() in 80-ui.ui.js)
//     hud,          'classic' | 'modern': class hud-<hud> on #hud
//     logo,         SVG markup of the title logo
//     font,         { family, size, sizeZh } -> the --font / --font-size tokens
//     sounds,       { 'ui.click': fn } optional overrides, read with sound(name);
//                   fn(ac, dest, t, opts) as in G.audio.register, played by
//                   G.audio.play in place of the registered synth (the name
//                   must still be registered, for its gap, bus and weight)
//   });
//   G.shellSkin.set(id)  swaps the text of <style id="skin">, sets
//     html[data-skin], switches the icon set, calls UI.reskin() (every window,
//     the HUD and the title are rebuilt, which also measures the safe areas
//     again), stores G.prefs 'skin.shell' and emits 'shellSkin' (id).
//
// "modern" is the look of src/style.css itself, so its css is empty.
(function () {
  'use strict';
  var G = globalThis.G;

  var skins = {}, order = [], active = null, styleEl = null;

  // The modern palette of W.chart (the warm ink of B's charts).
  var MODERN_CHART = {
    bg: '#fffdf6', ink: 'rgba(90,70,55,0.92)', grid: 'rgba(120,90,60,0.16)', axis: 'rgba(90,70,55,0.55)',
    year: 'rgba(120,90,60,0.38)', muted: 'rgba(125,105,91,0.9)', rule: 'rgba(61,47,40,0.45)', dot: '#fff',
    tipBg: 'rgba(61,47,40,0.93)', tipInk: '#fff6e6',
    // series colours by index: W.chart takes `color: <number>` as an index here
    series: ['#f2643d', '#17a398', '#f6b93b', '#3fa55b', '#8a6d5a', '#d8433b', '#8e6bbf', '#3f8fd0'],
  };

  // A sun, two hills and a rail that loops over them.
  var MODERN_LOGO = '<svg viewBox="0 0 220 96" width="220" height="96" aria-hidden="true">' +
    '<circle cx="168" cy="30" r="17" fill="#f6b93b"/>' +
    '<path d="M0 96 Q48 34 104 82 Q150 44 220 96 Z" fill="#6cc24a"/>' +
    '<path d="M0 96 Q60 62 120 96 Z" fill="#3fa55b"/>' +
    '<path d="M6 80 C40 20 62 20 84 54 C96 72 104 78 112 62 C122 40 104 22 94 40 C84 60 120 84 150 58 C172 40 196 52 214 74" fill="none" stroke="#d24b27" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M6 80 C40 20 62 20 84 54 C96 72 104 78 112 62 C122 40 104 22 94 40 C84 60 120 84 150 58 C172 40 196 52 214 74" fill="none" stroke="#fff3dc" stroke-width="1.6" stroke-dasharray="2 7" stroke-linecap="round"/>' +
    '<g fill="#17a398" stroke="#0e7f76" stroke-width="1.2"><rect x="33" y="27" width="13" height="8" rx="2.5" transform="rotate(-38 39 31)"/><rect x="47" y="19" width="13" height="8" rx="2.5" transform="rotate(-8 53 23)"/></g>' +
    '</svg>';

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function cssValue(v) { return String(v).replace(/[;{}<]/g, ''); }

  /** Token rules generated from a skin's `font` and `chart` fields. */
  function tokenCss(id, def) {
    var sel = 'html[data-skin="' + id + '"]', out = [], t = [];
    if (def.font) {
      if (def.font.family) t.push('--font:' + cssValue(def.font.family));
      if (def.font.size) t.push('--font-size:' + cssValue(def.font.size));
    }
    if (def.chart) {
      if (def.chart.bg) t.push('--chart-bg:' + cssValue(def.chart.bg));
      if (def.chart.ink) t.push('--chart-ink:' + cssValue(def.chart.ink));
      if (def.chart.grid) t.push('--chart-grid:' + cssValue(def.chart.grid));
    }
    if (t.length) out.push(sel + '{' + t.join(';') + '}');
    if (def.font && def.font.sizeZh) out.push(sel + ':lang(zh){--font-size:' + cssValue(def.font.sizeZh) + '}');
    return out.join('\n');
  }

  function styleNode() {
    if (styleEl && styleEl.parentNode) return styleEl;
    if (typeof document === 'undefined') return null;
    styleEl = document.getElementById('skin') || document.createElement('style');
    styleEl.id = 'skin';
    return styleEl;
  }

  var SK = G.shellSkin = {
    /** Register (or replace) a shell skin; see the header for the fields. */
    register: function (id, def) {
      if (!/^[a-z][\w-]*$/.test(id)) throw new Error('shellSkin.register: bad id ' + id);
      def = Object.assign({ id: id, label: 'skin.shell.' + id, css: '', window: { accent: 'none' }, hud: 'modern' }, def || {});
      def.id = id;
      if (!has(skins, id)) order.push(id);
      skins[id] = def;
      if (def.icons && G.icons && G.icons.addSpec) G.icons.addSpec(def.icons);
      if (active === id) SK.set(id, { persist: false, force: true });
      return def;
    },
    /** The definition of a skin (undefined when not registered). */
    get: function (id) { return skins[id]; },
    /** Ids of the registered skins, in the order they were registered. */
    list: function () { return order.slice(); },
    /** Call fn(def) for every registered skin. */
    each: function (fn) { for (var i = 0; i < order.length; i++) fn(skins[order[i]]); },
    /** Id of the active skin. */
    id: function () { return active || 'modern'; },
    /** Definition of the active skin. */
    def: function () { return skins[SK.id()] || skins.modern; },
    /**
     * Switch the shell skin (an unknown id falls back to modern).
     * opts: {persist: false} leaves the preference alone; {force: true}
     * applies again even when the skin is already active.
     * @returns {string} the id now active
     */
    set: function (id, opts) {
      opts = opts || {};
      var def = skins[id] || skins.modern;
      id = def.id;
      var changed = id !== active;
      if (!changed && !opts.force) {
        if (opts.persist !== false) G.prefs.set('skin.shell', id);
        return id;
      }
      active = id;
      var st = styleNode();
      if (st) {
        st.textContent = [tokenCss(id, def), def.css || ''].filter(Boolean).join('\n');
        // last in <head>, after every module stylesheet
        document.head.appendChild(st);
        var root = document.documentElement;
        root.setAttribute('data-skin', id);
        root.setAttribute('data-win-accent', (def.window && def.window.accent) || 'none');
      }
      if (G.icons && G.icons.use) G.icons.use(def.icons || { set: 'stroke24' });
      if (G.ui && G.ui.reskin) G.ui.reskin();
      if (opts.persist !== false) G.prefs.set('skin.shell', id);
      G.events.emit('shellSkin', id);
      return id;
    },
    /** Canvas palette for charts: the active skin's, completed from modern's. */
    chart: function () {
      var c = SK.def().chart, out = {}, k;
      for (k in MODERN_CHART) out[k] = MODERN_CHART[k];
      if (c) for (k in c) if (c[k] !== undefined && c[k] !== null) out[k] = c[k];
      return out;
    },
    /** A series colour of the active chart palette: a number is an index into it, anything else is a colour. */
    seriesColor: function (c, i) {
      var s = SK.chart().series;
      if (typeof c === 'number') return s[((c % s.length) + s.length) % s.length];
      return c || s[(i || 0) % s.length];
    },
    /** SVG markup of the title logo. */
    logo: function () { return SK.def().logo || skins.modern.logo; },
    /** HUD layout of the active skin: 'classic' | 'modern'. */
    hud: function () { return SK.def().hud || 'modern'; },
    /** A sound override of the active skin, or null. */
    sound: function (name) { var s = SK.def().sounds; return s && typeof s[name] === 'function' ? s[name] : null; },
  };

  SK.register('modern', {
    label: 'skin.shell.modern',
    css: '',
    icons: { set: 'stroke24' },
    chart: MODERN_CHART,
    window: { accent: 'none' },
    hud: 'modern',
    logo: MODERN_LOGO,
    font: null,
  });

  // The stored choice; an id that is no longer registered reads as modern
  // when applied. Boot loads the preferences before the UI exists, so the
  // first switch only sets the stylesheet, the attribute and the icon set.
  G.prefs.define('skin.shell', 'modern', function (v) { return typeof v === 'string' && /^[a-z][\w-]*$/.test(v); });
  G.events.on('pref', function (name, v) { if (name === 'skin.shell' && v !== active) SK.set(v, { persist: false }); });
  SK.set('modern', { persist: false });

  G.i18n.add({
    en: { 'skin.shell.modern': 'Modern' },
    zh: { 'skin.shell.modern': '现代' },
  });
})();
