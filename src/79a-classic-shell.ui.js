// 79a-classic-shell.ui.js -- the "classic" shell skin (track K-CL-SHELL,
// docs/fusion/PLAN.md 4.2-4.4): Lift Hill Tycoon's bevelled chrome written
// against this game's DOM, its full-colour 20 x 20 icon set with an alias
// table to the stroke24 names (and new classic icons for the names A never
// had), its dark chart palette, the classic HUD layout (a 40 px row of
// toolbar groups, a full-width status strip with the advisor chips at its
// right end), Verdana at 11 px (12 px in Chinese), A's animated coaster logo
// over the fused title, and A's short bevel click. Registered through
// G.shellSkin.register (79-shell-skin.ui.js); nothing here runs until the
// player picks the skin. UI LAYER.
//
// Window colours: Win() (80-ui.ui.js) puts the --wc / --wb ... variables of
// a window's accent colour on the window element; this skin paints the
// title bar, body, bevels, buttons and tabs with them. Windows of kinds
// without an accent take a colour from CLASSIC_ACCENTS below (by window
// element id) or the shell blue-grey of A's system windows.
//
// Adapted from Lift Hill Tycoon (MIT), src/style.css:1-318 (chrome rules),
// src/06_ui.js:7-158 (icon set), src/25_shell.js:224-283 and 1557-1572
// (title styles and logo), src/00_core.js:124-153 (colour helpers) and
// src/26_audio.js:147-150 (click).
(function () {
  'use strict';
  var G = globalThis.G;
  if (!G.shellSkin) return;

  // ------------------------------------------------------------ colours
  function parse(c) {
    c = String(c);
    return c.length === 4 ? [1, 2, 3].map(function (i) { return parseInt(c[i] + c[i], 16); })
      : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  }
  function rgb(r, g, b) { return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'; }
  function shade(c, f) {
    var p = parse(c);
    return f <= 1 ? rgb(p[0] * f, p[1] * f, p[2] * f)
      : rgb(p[0] + (255 - p[0]) * (f - 1), p[1] + (255 - p[1]) * (f - 1), p[2] + (255 - p[2]) * (f - 1));
  }
  function mix(a, b, t) {
    var x = parse(a), y = parse(b);
    return rgb(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
  }
  /** The window colour variables of accent c, as Win() derives them (UI.color.windowVars). */
  function winVars(c) {
    return '--wc:' + c + ';--wc-hi:' + shade(c, 1.35) + ';--wc-lo:' + shade(c, 0.6) +
      ';--wb:' + mix(c, '#e9e2d2', 0.8) + ';--wb-hi:' + mix(c, '#ffffff', 0.9) + ';--wb-lo:' + mix(c, '#6a6254', 0.62) +
      ';--wbtn:' + mix(c, '#efe8da', 0.7) + ';--wtab:' + mix(c, '#b8b0a0', 0.55);
  }
  // A's system-window blue-grey: the colour of everything without its own.
  var BASE = '#5a6e8c';
  // Window kinds with no accent in UI.accents, by window element id (A's
  // colours for the matching windows: land, footpath, scenery, map ...).
  var CLASSIC_ACCENTS = {
    'win-terrain': '#7a6a36', 'win-paths': '#6a6a6a', 'win-path_sign': '#6a6a6a',
    'win-scenery': '#3a6a3a', 'win-scenery_inspect': '#3a6a3a', 'win-minimap': '#4a6a2a',
    'win-marketing': '#7a5a2a', 'win-weather': '#2f6a9c', 'win-scn_brief': '#3a7a3a', 'win-scn_result': '#3a7a3a',
  };

  // ------------------------------------------------------------ icons
  // A's colour icons (outline #1d1a16, fills baked in), unchanged.
  function aIcons() {
    const K = '#1d1a16';                                   // outline colour
    const o = (w) => `stroke="${K}" stroke-width="${w || 1.2}" stroke-linejoin="round" stroke-linecap="round"`;
    const person = (x, shirt, pants, hat) =>
      `<circle cx="${x}" cy="5" r="2.3" fill="#f2c9a0" ${o(1)}/>` +
      (hat ? `<path d="M${x - 2.6} 4.2h5.2l-.6-2.4h-4z" fill="${hat}" ${o(0.9)}/>` : '') +
      `<path d="M${x - 3} 8.2h6l.6 5.3h-7.2z" fill="${shirt}" ${o(1)}/>` +
      `<path d="M${x - 2.6} 13.5h5.2l-.3 5h-1.8l-.3-3-.3 3h-1.8z" fill="${pants}" ${o(1)}/>`;
    const trackV = `<path d="M10 19.5V.5" stroke="${K}" stroke-width="6.4"/><path d="M10 19.5V.5" stroke="#8a5a2e" stroke-width="5" stroke-dasharray="1.3 1.9"/><path d="M8.3 19.5V.5M11.7 19.5V.5" stroke="#dfe3ea" stroke-width="1.1"/>`;
    // Curved track piece icon: quarter arc from the bottom edge turning left/right.
    const curve = (r, left) => {
      const sx = left ? 5 + r : 15 - r, cx = left ? sx - r : sx + r, cy = 18.5, sw = left ? 0 : 1;
      const arc = (rr) => {
        const x0 = left ? cx + rr : cx - rr, y1 = cy - rr;
        return `M${x0} ${cy}A${rr} ${rr} 0 0 ${sw} ${cx} ${y1}`;
      };
      const ex = cx, ey = cy - r;
      const ah = left ? `M${ex - 0.5} ${ey - 3.2}l-3.4 3.2 3.4 3.2z` : `M${ex + 0.5} ${ey - 3.2}l3.4 3.2-3.4 3.2z`;
      return `<path d="${arc(r)}" fill="none" stroke="${K}" stroke-width="6.4"/>` +
        `<path d="${arc(r)}" fill="none" stroke="#8a5a2e" stroke-width="5" stroke-dasharray="1.3 1.9"/>` +
        `<path d="${arc(r - 1.7)}" fill="none" stroke="#dfe3ea" stroke-width="1.1"/><path d="${arc(r + 1.7)}" fill="none" stroke="#dfe3ea" stroke-width="1.1"/>` +
        `<path d="${ah}" fill="#ffd34a" ${o(0.9)}/>`;
    };
    const set = {
      pause: `<rect x="4.5" y="3.5" width="4" height="13" rx="1" fill="#f2efe6" ${o()}/><rect x="11.5" y="3.5" width="4" height="13" rx="1" fill="#f2efe6" ${o()}/>`,
      play: `<path d="M6 3.5l10 6.5-10 6.5z" fill="#8ee05a" ${o()}/>`,
      speed: `<path d="M2 5l7 5-7 5zM10 5l7 5-7 5z" fill="#ffd34a" ${o()}/>`,
      zoom_in: `<circle cx="8.3" cy="8.3" r="5.6" fill="#d8ecff" ${o(1.4)}/><path d="M12.4 12.4l4.8 4.8" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M5.6 8.3h5.4M8.3 5.6v5.4" stroke="${K}" stroke-width="1.7"/>`,
      zoom_out: `<circle cx="8.3" cy="8.3" r="5.6" fill="#d8ecff" ${o(1.4)}/><path d="M12.4 12.4l4.8 4.8" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M5.6 8.3h5.4" stroke="${K}" stroke-width="1.7"/>`,
      rotate: `<path d="M15.6 10a5.6 5.6 0 1 1-1.9-4.2" fill="none" stroke="${K}" stroke-width="3.4" stroke-linecap="round"/><path d="M15.6 10a5.6 5.6 0 1 1-1.9-4.2" fill="none" stroke="#8ee05a" stroke-width="1.7" stroke-linecap="round"/><path d="M11.4 2.4l5.6.9-1.9 5z" fill="#8ee05a" ${o()}/>`,
      view: `<path d="M1.5 10S4.7 4.5 10 4.5 18.5 10 18.5 10 15.3 15.5 10 15.5 1.5 10 1.5 10z" fill="#fff" ${o()}/><circle cx="10" cy="10" r="3.4" fill="#3b7dd8" ${o()}/><circle cx="10" cy="10" r="1.3" fill="#111"/>`,
      grid: `<path d="M2 7.5v3l8 4 8-4v-3l-8 4z" fill="#8a5a2e" ${o()}/><path d="M10 3.5l8 4-8 4-8-4z" fill="#8ed05a" ${o()}/><path d="M6 5.5l8 4M14 5.5l-8 4" stroke="${K}" stroke-width=".9"/>`,
      land: `<path d="M1.5 17.5v-3l5-6.5 3 3 3.5-5.5 5.5 9v3z" fill="#8a5a2e" ${o()}/><path d="M1.5 14.5l5-6.5 3 3 3.5-5.5 5.5 9-3.2-1.6-2.3 1.1-2.4-2-2.6 1.6-2-1.3z" fill="#6cc04a" ${o(1)}/>`,
      raise: `<path d="M2 18v-3l8-4 8 4v3z" fill="#6cc04a" ${o()}/><path d="M10 1.5l4.5 5h-3v3.5h-3V6.5h-3z" fill="#ffd34a" ${o()}/>`,
      lower: `<path d="M2 18v-3l8-4 8 4v3z" fill="#6cc04a" ${o()}/><path d="M10 10.5l4.5-5h-3V2h-3v3.5h-3z" fill="#ffd34a" ${o()}/>`,
      water: `<path d="M10 2.2c3.6 5 5.7 7.8 5.7 10.4a5.7 5.7 0 0 1-11.4 0c0-2.6 2.1-5.4 5.7-10.4z" fill="#4aa0ff" ${o()}/><path d="M7.2 12.8a2.9 2.9 0 0 0 2.3 2.8" stroke="#dff1ff" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
      tree: `<rect x="8.7" y="12" width="2.6" height="6.5" fill="#7a4a22" ${o(0.9)}/><circle cx="10" cy="8" r="6.2" fill="#3fa03a" ${o()}/><circle cx="7.8" cy="6.2" r="2.1" fill="#78d468"/>`,
      scenery: `<rect x="10.7" y="11" width="2.4" height="7" fill="#7a4a22" ${o(0.9)}/><circle cx="11.9" cy="7.2" r="5.6" fill="#3fa03a" ${o()}/><circle cx="10" cy="5.6" r="1.9" fill="#78d468"/><path d="M4.5 18.5v-4" stroke="#2a7a2a" stroke-width="1.2"/><circle cx="4.5" cy="13.2" r="2.3" fill="#ff5a8a" ${o(1)}/><circle cx="4.5" cy="13.2" r=".9" fill="#ffe14a"/>`,
      shrub: `<path d="M3 16c-1.5-4 1.5-8 4.5-7 1-3 5-3.5 6.5-.5 3-.5 5 3 3 7.5z" fill="#3fa03a" ${o()}/><circle cx="8" cy="11" r="1.5" fill="#78d468"/><circle cx="12.5" cy="10" r="1.2" fill="#78d468"/>`,
      flower: `<path d="M10 18.5V10" stroke="#2a7a2a" stroke-width="1.6"/><path d="M10 14c-3-1-4-3-3.5-4.5 2 0 3.5 2 3.5 4.5z" fill="#3fa03a" ${o(0.8)}/><circle cx="10" cy="6" r="2.2" fill="#ffe14a" ${o()}/><circle cx="10" cy="2.6" r="1.8" fill="#ff5a8a" ${o(0.9)}/><circle cx="13.4" cy="6" r="1.8" fill="#ff5a8a" ${o(0.9)}/><circle cx="6.6" cy="6" r="1.8" fill="#ff5a8a" ${o(0.9)}/><circle cx="10" cy="9.4" r="1.8" fill="#ff5a8a" ${o(0.9)}/>`,
      path: `<path d="M7.2 2h5.6L17.5 18h-15z" fill="#c2bdb2" ${o()}/><path d="M10 3.5v2.6M10 8.6v3M10 14.4v3" stroke="#fffbe8" stroke-width="1.4"/>`,
      queue: `<path d="M7.2 2h5.6L17.5 18h-15z" fill="#b89a7a" ${o()}/><path d="M5.5 18l2.8-16M14.5 18l-2.8-16" stroke="#e8e8e8" stroke-width="1.3"/><path d="M5.6 13l.4 3M8 3l.3 2.2M14.4 13l-.4 3M12 3l-.3 2.2" stroke="${K}" stroke-width="1"/>`,
      ride: `<path d="M1.5 17.5c3.5 0 4-12.5 8-12.5s3.5 8 6 8c1.5 0 2-1.5 3-1.5" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M1.5 17.5c3.5 0 4-12.5 8-12.5s3.5 8 6 8c1.5 0 2-1.5 3-1.5" fill="none" stroke="#e84a3a" stroke-width="1.5" stroke-linecap="round"/><path d="M6 18.5v-6M9.5 18.5V6M13 18.5v-8M16.5 18.5v-6" stroke="#6a6a6a" stroke-width="1"/><rect x="6.8" y="2.2" width="5" height="3.2" rx="1" fill="#3b7dd8" ${o(1)}/>`,
      coaster: `<path d="M1.5 16c3.5 0 4-11 8-11s3.5 7 6 7c1.5 0 2-1.5 3-1.5" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M1.5 16c3.5 0 4-11 8-11s3.5 7 6 7c1.5 0 2-1.5 3-1.5" fill="none" stroke="#ffd34a" stroke-width="1.5" stroke-linecap="round"/><path d="M6 18.5v-6M9.5 18.5V6M13 18.5v-7M16.5 18.5v-6.5" stroke="#6a6a6a" stroke-width="1"/>`,
      flat_ride: `<path d="M2.5 8l7.5-5.5L17.5 8z" fill="#e84a3a" ${o()}/><path d="M6 8l4-5.5L14 8" fill="none" stroke="#fff" stroke-width="1"/><path d="M4.5 8v6.5M10 8v6.5M15.5 8v6.5" stroke="${K}" stroke-width="1.1"/><circle cx="7.2" cy="12" r="1.4" fill="#fff" ${o(0.8)}/><circle cx="12.8" cy="11" r="1.4" fill="#fff" ${o(0.8)}/><rect x="2.5" y="14.5" width="15" height="3.2" rx=".8" fill="#ffd34a" ${o()}/>`,
      shop: `<rect x="3.5" y="9" width="13" height="8.5" fill="#f4e2b8" ${o()}/><path d="M2 9l2-5.5h12L18 9z" fill="#e84a3a" ${o()}/><path d="M6.2 3.6l-1 5.4M10 3.6V9M13.8 3.6l1 5.4" stroke="#fff" stroke-width="1.7"/><rect x="7.5" y="11.5" width="5" height="6" fill="#8a5a2e" ${o(0.9)}/>`,
      finance: `<circle cx="10" cy="10" r="7.6" fill="#f2c230" ${o()}/><circle cx="10" cy="10" r="5.7" fill="none" stroke="#b8860b" stroke-width=".9"/><path d="M12.4 7.2c-.5-1-1.4-1.4-2.4-1.4-1.4 0-2.4.8-2.4 1.9 0 2.7 5 1.4 5 4.3 0 1.2-1.1 2-2.6 2-1.2 0-2.2-.5-2.7-1.5M10 4.3v11.4" fill="none" stroke="#6a4800" stroke-width="1.4" stroke-linecap="round"/>`,
      research: `<path d="M7.4 2.2h5.2M8.4 2.2v5.4L3.3 16.3a1.5 1.5 0 0 0 1.3 2.2h10.8a1.5 1.5 0 0 0 1.3-2.2L11.6 7.6V2.2" fill="#eaf5ff" ${o()}/><path d="M5.3 13.2h9.4l1.7 3.2a.9.9 0 0 1-.8 1.3H4.4a.9.9 0 0 1-.8-1.3z" fill="#6ad04a"/><circle cx="9" cy="11" r="1" fill="#6ad04a"/><circle cx="11" cy="9.2" r=".7" fill="#6ad04a"/>`,
      rides: `<circle cx="10" cy="8.2" r="6.2" fill="none" stroke="${K}" stroke-width="1.7"/><path d="M10 2v12.4M3.8 8.2h12.4M5.6 3.8l8.8 8.8M14.4 3.8l-8.8 8.8" stroke="#6a6a6a" stroke-width=".9"/><path d="M5.5 18.5L10 8.2l4.5 10.3" fill="none" stroke="${K}" stroke-width="1.5"/><circle cx="10" cy="2" r="1.5" fill="#e84a3a" ${o(0.8)}/><circle cx="16.2" cy="8.2" r="1.5" fill="#3b7dd8" ${o(0.8)}/><circle cx="3.8" cy="8.2" r="1.5" fill="#ffd34a" ${o(0.8)}/>`,
      park: `<path d="M1.5 18.5c1.5-3 5-4 8.5-4s7 1 8.5 4z" fill="#6cc04a" ${o()}/><path d="M6 16V2.5" stroke="${K}" stroke-width="1.7"/><path d="M6.5 3h10l-2.6 3.2 2.6 3.2h-10z" fill="#e84a3a" ${o()}/>`,
      staff: person(10, '#3b5bb8', '#2a3a70', '#3b5bb8'),
      guests: `<g transform="translate(-3.2,.5) scale(.95)">${person(9, '#e84a3a', '#3a4a8a')}</g><g transform="translate(3.6,.8) scale(.95)">${person(10, '#ffd34a', '#5a3a1a')}</g>`,
      guest: person(10, '#e84a3a', '#3a4a8a'),
      map: `<path d="M2 4.5l5-2 6 2 5-2v13l-5 2-6-2-5 2z" fill="#f0e6c8" ${o()}/><path d="M3.5 10c2-1 3-3 5-2s2.5 3 5 2.5 3 0 3 0" fill="none" stroke="#4aa0ff" stroke-width="1.6"/><circle cx="12.5" cy="6.8" r="1.8" fill="#6cc04a"/><path d="M7 2.5v13M13 4.5v13" stroke="${K}" stroke-width=".8"/>`,
      disk: `<path d="M3 3h11.5L17 5.5V17H3z" fill="#3a5ab0" ${o()}/><rect x="6" y="3" width="7" height="5" fill="#dfe6f0" ${o(0.8)}/><rect x="10.5" y="4" width="1.6" height="3" fill="#3a5ab0"/><rect x="5" y="11" width="10" height="6" fill="#f5f5f0" ${o(0.8)}/>`,
      messages: `<rect x="2" y="4.5" width="16" height="11" rx="1" fill="#fff6d8" ${o()}/><path d="M2.6 5.2l7.4 5.8 7.4-5.8" fill="none" ${o()}/>`,
      lang: `<circle cx="10" cy="10" r="7.6" fill="#6ab0f0" ${o()}/><path d="M2.6 10h14.8M10 2.4c-3 3.4-3 11.8 0 15.2M10 2.4c3 3.4 3 11.8 0 15.2" fill="none" stroke="${K}" stroke-width=".9"/><path d="M4.5 6.5c1.5 1 3 .5 4 1.5s-.5 2.5 1 3 2 2 1.5 3.5" fill="none" stroke="#6cc04a" stroke-width="1.6"/>`,
      bench: `<path d="M2.5 8.5h15M2.5 11.5h15" stroke="${K}" stroke-width="3" stroke-linecap="round"/><path d="M2.5 8.5h15M2.5 11.5h15" stroke="#b07a40" stroke-width="1.6" stroke-linecap="round"/><path d="M4.5 11.5v6M15.5 11.5v6M4.5 8.5v-4M15.5 8.5v-4" stroke="${K}" stroke-width="1.5"/>`,
      bin: `<path d="M5 6.5h10l-1 11.5H6z" fill="#3a8a4a" ${o()}/><rect x="4" y="4" width="12" height="2.8" rx="1" fill="#2a6a3a" ${o()}/><path d="M8 9v7M12 9v7" stroke="#1f5a2a" stroke-width="1"/>`,
      lamp: `<path d="M10 7.5V18M7 18.5h6" stroke="${K}" stroke-width="1.6"/><path d="M6.8 7.5h6.4l-1-4.5H7.8z" fill="#fff38a" ${o()}/><path d="M7.2 3h5.6" stroke="${K}" stroke-width="1.6"/>`,
      fence: `<path d="M3.5 5v13M8 5v13M12.5 5v13M17 5v13" stroke="${K}" stroke-width="2.6" stroke-linecap="round"/><path d="M3.5 5v13M8 5v13M12.5 5v13M17 5v13" stroke="#c89458" stroke-width="1.2" stroke-linecap="round"/><path d="M1.5 8.5h17M1.5 13.5h17" stroke="${K}" stroke-width="2.4"/><path d="M1.5 8.5h17M1.5 13.5h17" stroke="#a8743e" stroke-width="1.1"/>`,
      statue: `<rect x="5" y="14" width="10" height="4.5" fill="#b8b4aa" ${o()}/><circle cx="10" cy="4" r="2" fill="#9fb8a8" ${o(1)}/><path d="M7.5 14l.5-6.5h4l.5 6.5zM8 8l-2.5 2.5M12 8l2 -3" fill="#9fb8a8" ${o(1)}/>`,
      fountain: `<path d="M2.5 14h15l-1.5 4.5H4z" fill="#b8b4aa" ${o()}/><path d="M3 14c1.5-1 12.5-1 14 0" fill="#4aa0ff" ${o(0.9)}/><path d="M10 13V6M10 6c-2-3-5-2-6 1M10 6c2-3 5-2 6 1" fill="none" stroke="#4aa0ff" stroke-width="1.6" stroke-linecap="round"/><circle cx="10" cy="4.5" r="1.4" fill="#bfe2ff"/>`,
      demolish: `<rect x="2.5" y="8.5" width="10" height="6" rx="1" fill="#f2c230" ${o()}/><rect x="4" y="5" width="5" height="3.6" fill="#f2c230" ${o()}/><rect x="4.8" y="5.8" width="3.4" height="2" fill="#bfe2ff"/><path d="M12.5 10l3-3 2 .5-.5 9h-4" fill="#a0a0a0" ${o()}/><rect x="2" y="14.5" width="11" height="3.5" rx="1.7" fill="#3a3a3a" ${o()}/><circle cx="4.3" cy="16.2" r=".9" fill="#999"/><circle cx="7.5" cy="16.2" r=".9" fill="#999"/><circle cx="10.7" cy="16.2" r=".9" fill="#999"/>`,
      up: `<path d="M10 2.5l6.5 7h-4v8h-5v-8h-4z" fill="#8ee05a" ${o()}/>`,
      down: `<path d="M10 17.5l6.5-7h-4v-8h-5v8h-4z" fill="#ff8a5a" ${o()}/>`,
      left: `<path d="M2.5 10l7-6.5v4h8v5h-8v4z" fill="#ffd34a" ${o()}/>`,
      right: `<path d="M17.5 10l-7-6.5v4h-8v5h8v4z" fill="#ffd34a" ${o()}/>`,
      straight: trackV,
      curve_l: curve(8, true),
      curve_r: curve(8, false),
      curve_l_small: curve(5.5, true),
      curve_r_small: curve(5.5, false),
      curve_l_large: curve(10.5, true),
      curve_r_large: curve(10.5, false),
      s_bend: `<path d="M7 19c0-5 6-5 6-9.5S7 5 7 1" fill="none" stroke="${K}" stroke-width="6.4"/><path d="M7 19c0-5 6-5 6-9.5S7 5 7 1" fill="none" stroke="#8a5a2e" stroke-width="5" stroke-dasharray="1.3 1.9"/><path d="M5.3 19c0-5 6-5 6-9.5S5.3 5 5.3 1M8.7 19c0-5 6-5 6-9.5S8.7 5 8.7 1" fill="none" stroke="#dfe3ea" stroke-width="1.1"/>`,
      slope_up: `<path d="M1.5 16.5h5l7-10h5" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.5 16.5h5l7-10h5" fill="none" stroke="#c9ced6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 14.5v4M14 7v11.5" stroke="#6a6a6a" stroke-width="1"/>`,
      slope_down: `<path d="M1.5 6.5h5l7 10h5" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.5 6.5h5l7 10h5" fill="none" stroke="#c9ced6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 7v11.5" stroke="#6a6a6a" stroke-width="1"/>`,
      steep_up: `<path d="M1.5 17.5h5l4-15h8" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.5 17.5h5l4-15h8" fill="none" stroke="#ff8a5a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      steep_down: `<path d="M1.5 2.5h8l4 15h5" fill="none" stroke="${K}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.5 2.5h8l4 15h5" fill="none" stroke="#ff8a5a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
      level: `<path d="M1.5 11h17" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M1.5 11h17" stroke="#c9ced6" stroke-width="1.4" stroke-linecap="round"/>`,
      bank_l: `<path d="M3 15l14-6" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M3 15l14-6" stroke="#c9ced6" stroke-width="1.4" stroke-linecap="round"/><path d="M10 12v6.5" stroke="#6a6a6a" stroke-width="1.4"/><path d="M4 7.5l3-3.5v2h4v3H7v2z" fill="#ffd34a" ${o(0.9)}/>`,
      bank_r: `<path d="M3 9l14 6" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M3 9l14 6" stroke="#c9ced6" stroke-width="1.4" stroke-linecap="round"/><path d="M10 12v6.5" stroke="#6a6a6a" stroke-width="1.4"/><path d="M16 7.5l-3-3.5v2H9v3h4v2z" fill="#ffd34a" ${o(0.9)}/>`,
      loop: `<path d="M1 17h7.5c-3 0-5-2.5-5-6.5a6.5 6.5 0 0 1 13 0c0 4-2 6.5-5 6.5H19" fill="none" stroke="${K}" stroke-width="3" stroke-linecap="round"/><path d="M1 17h7.5c-3 0-5-2.5-5-6.5a6.5 6.5 0 0 1 13 0c0 4-2 6.5-5 6.5H19" fill="none" stroke="#e84a3a" stroke-width="1.4" stroke-linecap="round"/>`,
      corkscrew: `<path d="M1.5 12c3 0 3-6 6-6s2 8 5 8 3-6 6-6" fill="none" stroke="${K}" stroke-width="3" stroke-linecap="round"/><path d="M1.5 12c3 0 3-6 6-6s2 8 5 8 3-6 6-6" fill="none" stroke="#b43cdc" stroke-width="1.4" stroke-linecap="round"/><ellipse cx="10" cy="10" rx="7" ry="5" fill="none" stroke="#6a6a6a" stroke-width=".7" stroke-dasharray="1.5 1.5"/>`,
      chain: `<rect x="3" y="2.5" width="6" height="8" rx="3" fill="none" stroke="${K}" stroke-width="2.6"/><rect x="11" y="9.5" width="6" height="8" rx="3" fill="none" stroke="${K}" stroke-width="2.6"/><rect x="3" y="2.5" width="6" height="8" rx="3" fill="none" stroke="#c9ced6" stroke-width="1.1"/><rect x="11" y="9.5" width="6" height="8" rx="3" fill="none" stroke="#c9ced6" stroke-width="1.1"/><path d="M7 8.5l6 3" stroke="${K}" stroke-width="2.6"/><path d="M7 8.5l6 3" stroke="#c9ced6" stroke-width="1.1"/>`,
      brakes: `${trackV}<rect x="5" y="6" width="10" height="2.4" fill="#e84a3a" ${o(0.9)}/><rect x="5" y="11.5" width="10" height="2.4" fill="#e84a3a" ${o(0.9)}/>`,
      station: `<rect x="2" y="12.5" width="16" height="3" fill="#c2bdb2" ${o()}/><path d="M3.5 12.5V7M16.5 12.5V7" stroke="${K}" stroke-width="1.4"/><path d="M1.5 7.5L10 3l8.5 4.5z" fill="#3b7dd8" ${o()}/><path d="M1 17.5h18" stroke="#6a6a6a" stroke-width="1.6"/>`,
      entrance: `<path d="M3 18V6.5a7 5 0 0 1 14 0V18h-3.5V9.5h-7V18z" fill="#e8d8b0" ${o()}/><path d="M7 14h5.5M10 11l3 3-3 3" fill="none" stroke="#2a9a3a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      exit: `<path d="M3 18V6.5a7 5 0 0 1 14 0V18h-3.5V9.5h-7V18z" fill="#e8d8b0" ${o()}/><path d="M13 14H7.5M10 11l-3 3 3 3" fill="none" stroke="#e05a2a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      close: `<path d="M5 5l10 10M15 5L5 15" stroke="${K}" stroke-width="3.2" stroke-linecap="round"/><path d="M5 5l10 10M15 5L5 15" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`,
      check: `<path d="M3.5 10.5l4 4 9-9" fill="none" stroke="${K}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 10.5l4 4 9-9" fill="none" stroke="#8ee05a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
      plus: `<path d="M10 3.5v13M3.5 10h13" stroke="${K}" stroke-width="3.6" stroke-linecap="round"/><path d="M10 3.5v13M3.5 10h13" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`,
      minus: `<path d="M3.5 10h13" stroke="${K}" stroke-width="3.6" stroke-linecap="round"/><path d="M3.5 10h13" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`,
      info: `<circle cx="10" cy="10" r="7.6" fill="#3b7dd8" ${o()}/><circle cx="10" cy="6" r="1.3" fill="#fff"/><path d="M10 9v5.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`,
      gear: `<path d="M8.6 1.8h2.8l.4 2.3 1.6.7 1.9-1.3 2 2-1.3 1.9.7 1.6 2.3.4v2.8l-2.3.4-.7 1.6 1.3 1.9-2 2-1.9-1.3-1.6.7-.4 2.3H8.6l-.4-2.3-1.6-.7-1.9 1.3-2-2 1.3-1.9-.7-1.6-2.3-.4V8.6l2.3-.4.7-1.6-1.3-1.9 2-2 1.9 1.3 1.6-.7z" fill="#b8bcc4" ${o(1)}/><circle cx="10" cy="10" r="2.8" fill="#fff" ${o(1)}/>`,
      trash: `<path d="M4.5 6h11l-1 12h-9z" fill="#b8bcc4" ${o()}/><path d="M3 5.5h14M8 5V3h4v2" fill="none" ${o()}/><path d="M8 8.5v7M12 8.5v7" stroke="${K}" stroke-width="1"/>`,
      hand: `<path d="M6 18c-2-2-3.5-4.5-3.5-6.5 0-1 1.5-1.5 2.3-.5L6.5 13V4.5a1.2 1.2 0 0 1 2.4 0V10V3a1.2 1.2 0 0 1 2.4 0v7V4a1.2 1.2 0 0 1 2.4 0v6.5V6.5a1.2 1.2 0 0 1 2.4 0V13c0 2.5-1 4-2.2 5z" fill="#f2c9a0" ${o(1)}/>`,
      locate: `<circle cx="10" cy="10" r="5.5" fill="none" stroke="${K}" stroke-width="2.6"/><circle cx="10" cy="10" r="5.5" fill="none" stroke="#e84a3a" stroke-width="1.2"/><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4" stroke="${K}" stroke-width="1.6"/><circle cx="10" cy="10" r="1.5" fill="#e84a3a"/>`,
      rename: `<path d="M3 17l1-4 9.5-9.5 3 3L7 16z" fill="#ffd34a" ${o()}/><path d="M11.8 5.2l3 3" ${o()}/><path d="M3 17l1-4 3 3z" fill="#f2c9a0" ${o(0.9)}/>`,
      status_open: `<rect x="6" y="1.5" width="8" height="17" rx="2" fill="#3a3a3a" ${o()}/><circle cx="10" cy="5.5" r="2" fill="#5a2a2a"/><circle cx="10" cy="10" r="2" fill="#5a5a2a"/><circle cx="10" cy="14.5" r="2.2" fill="#6aff5a"/>`,
      status_test: `<rect x="6" y="1.5" width="8" height="17" rx="2" fill="#3a3a3a" ${o()}/><circle cx="10" cy="5.5" r="2" fill="#5a2a2a"/><circle cx="10" cy="10" r="2.2" fill="#ffe14a"/><circle cx="10" cy="14.5" r="2" fill="#2a5a2a"/>`,
      status_closed: `<rect x="6" y="1.5" width="8" height="17" rx="2" fill="#3a3a3a" ${o()}/><circle cx="10" cy="5.5" r="2.2" fill="#ff4a3a"/><circle cx="10" cy="10" r="2" fill="#5a5a2a"/><circle cx="10" cy="14.5" r="2" fill="#2a5a2a"/>`,
      graph: `<rect x="2" y="2.5" width="16" height="15" fill="#fff" ${o()}/><path d="M4 15l3.5-5 3 3 5.5-8" fill="none" stroke="#e84a3a" stroke-width="1.6" stroke-linejoin="round"/><path d="M4 5v10.5h12.5" fill="none" stroke="#6a6a6a" stroke-width=".9"/>`,
      chart: `<rect x="3" y="10" width="3.5" height="8" fill="#3b7dd8" ${o(1)}/><rect x="8.3" y="5" width="3.5" height="13" fill="#6cc04a" ${o(1)}/><rect x="13.6" y="8" width="3.5" height="10" fill="#ffd34a" ${o(1)}/>`,
      palette: `<path d="M10 2c4.5 0 8 3 8 7 0 2.5-2 3.5-4 3.3-1.5-.1-2.3 1-1.6 2.3.8 1.5-.2 3.4-2.4 3.4-4.4 0-8-3.5-8-8S5.5 2 10 2z" fill="#f0dcb8" ${o()}/><circle cx="6" cy="8" r="1.5" fill="#e84a3a"/><circle cx="9" cy="5" r="1.5" fill="#ffd34a"/><circle cx="13.2" cy="6" r="1.5" fill="#6cc04a"/><circle cx="6.5" cy="12.3" r="1.5" fill="#3b7dd8"/>`,
      vehicle: `<path d="M2.5 13.5V9.5l2.5-3h9l3 3.5v2.5z" fill="#e84a3a" ${o()}/><rect x="6" y="7.5" width="6.5" height="3" fill="#bfe2ff" ${o(0.8)}/><circle cx="6" cy="14.5" r="2" fill="#3a3a3a" ${o(1)}/><circle cx="14" cy="14.5" r="2" fill="#3a3a3a" ${o(1)}/><path d="M1 17.5h18" stroke="#6a6a6a" stroke-width="1.4"/>`,
      customers: `<g transform="translate(-3,0) scale(.9)">${person(8, '#6cc04a', '#3a4a8a')}</g><path d="M12 10h6M15.5 7.5L18 10l-2.5 2.5" fill="none" stroke="${K}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
      calendar: `<rect x="2.5" y="3.5" width="15" height="14" rx="1" fill="#fff" ${o()}/><path d="M2.5 7.5h15" stroke="${K}" stroke-width="1"/><rect x="2.5" y="3.5" width="15" height="4" fill="#e84a3a" ${o()}/><path d="M6 2v3M14 2v3" stroke="${K}" stroke-width="1.5" stroke-linecap="round"/><path d="M5.5 10.5h2M9 10.5h2M12.5 10.5h2M5.5 13.8h2M9 13.8h2" stroke="#6a6a6a" stroke-width="1.6"/>`,
      sun: `<circle cx="10" cy="10" r="4.2" fill="#ffd34a" ${o()}/><path d="M10 1.5v2.5M10 16v2.5M1.5 10H4M16 10h2.5M4 4l1.8 1.8M14.2 14.2L16 16M16 4l-1.8 1.8M5.8 14.2L4 16" stroke="#f0a020" stroke-width="1.7" stroke-linecap="round"/>`,
      partly: `<circle cx="7.5" cy="7.5" r="3.6" fill="#ffd34a" ${o()}/><path d="M7.5 1.5v1.8M1.5 7.5h1.8M3.2 3.2l1.3 1.3M11.8 3.2l-1.3 1.3" stroke="#f0a020" stroke-width="1.5" stroke-linecap="round"/><path d="M6 16.5a3 3 0 0 1 .3-6 4.2 4.2 0 0 1 8 .8 2.6 2.6 0 0 1 .7 5.2z" fill="#f4f6fa" ${o()}/>`,
      cloud: `<path d="M4.5 15.5a3.3 3.3 0 0 1 .2-6.6 5 5 0 0 1 9.5 1 2.8 2.8 0 0 1 .8 5.6z" fill="#dfe4ec" ${o()}/>`,
      rain: `<path d="M4.5 11.5a3.3 3.3 0 0 1 .2-6.6 5 5 0 0 1 9.5 1 2.8 2.8 0 0 1 .8 5.6z" fill="#b8c0cc" ${o()}/><path d="M6 13.5l-1 3M10 13.5l-1 3M14 13.5l-1 3" stroke="#3b7dd8" stroke-width="1.6" stroke-linecap="round"/>`,
      storm: `<path d="M4.5 11a3.3 3.3 0 0 1 .2-6.6 5 5 0 0 1 9.5 1 2.8 2.8 0 0 1 .8 5.6z" fill="#8a909c" ${o()}/><path d="M10.5 10.5l-3 4h3l-2 4.5 5-6h-3l2-2.5z" fill="#ffd34a" ${o(0.9)}/><path d="M5 13l-1 2.5M15 13l-1 2.5" stroke="#3b7dd8" stroke-width="1.5" stroke-linecap="round"/>`,
      thermometer: `<path d="M8 3.5a2 2 0 0 1 4 0v8.2a3.8 3.8 0 1 1-4 0z" fill="#fff" ${o()}/><circle cx="10" cy="14.8" r="2.2" fill="#e84a3a"/><path d="M10 13V7" stroke="#e84a3a" stroke-width="1.6"/>`,
      wrench: `<path d="M15.5 2.5a4 4 0 0 0-5 5L2.8 15.2a1.8 1.8 0 0 0 2.5 2.5L13 10a4 4 0 0 0 5-5l-2.4 2.4-2.2-.6-.6-2.2z" fill="#b8bcc4" ${o()}/>`,
      broom: `<path d="M14.5 2l-6 9" stroke="#8a5a2e" stroke-width="2.2" stroke-linecap="round"/><path d="M8.5 9.5l-5.5 7 3 1.5 1.5-2 .5 2.5 2.5 .5 1-2.5 1.5 1.5 1-5z" fill="#e8c860" ${o()}/>`,
      shield: `<path d="M10 2l6.5 2.5v5c0 4.2-3 7.4-6.5 8.5-3.5-1.1-6.5-4.3-6.5-8.5v-5z" fill="#3b5bb8" ${o()}/><path d="M10 5.5l1.2 2.5 2.7.3-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.3z" fill="#ffd34a" ${o(0.7)}/>`,
      mask: `<path d="M2.5 5.5c4-2 11-2 15 0 0 6-3 10.5-7.5 10.5S2.5 11.5 2.5 5.5z" fill="#ffd34a" ${o()}/><path d="M5.5 8.5c1-1 2.5-1 3.5 0M11 8.5c1-1 2.5-1 3.5 0" fill="none" ${o(1.2)}/><path d="M6.5 11.5c2 2.3 5 2.3 7 0" fill="#e84a3a" ${o(1)}/>`,
      thought: `<path d="M3.5 11a4.5 4.5 0 0 1 2-7.3A5 5 0 0 1 14.5 4 4 4 0 0 1 16 11.3a3.8 3.8 0 0 1-5.6 1.2 4.3 4.3 0 0 1-6.9-1.5z" fill="#fff" ${o()}/><circle cx="5" cy="15" r="1.5" fill="#fff" ${o(1)}/><circle cx="2.8" cy="17.8" r="1" fill="#fff" ${o(0.9)}/>`,
      bag: `<path d="M3.5 7h13l-1 11h-11z" fill="#e8a040" ${o()}/><path d="M7 9V5.5a3 3 0 0 1 6 0V9" fill="none" ${o(1.3)}/>`,
      warning: `<path d="M10 2l8.5 15.5h-17z" fill="#ffd34a" ${o()}/><path d="M10 7v5" stroke="${K}" stroke-width="2.2" stroke-linecap="round"/><circle cx="10" cy="14.8" r="1.2" fill="${K}"/>`,
      star: `<path d="M10 1.8l2.5 5.3 5.8.7-4.3 4 1.1 5.8L10 14.8l-5.1 2.8L6 11.8l-4.3-4 5.8-.7z" fill="#ffd34a" ${o()}/>`,
      megaphone: `<path d="M3 8h3l8-4.5v13L6 12H3z" fill="#e84a3a" ${o()}/><path d="M6 12l1.5 5h2L9 12.5" fill="#b8bcc4" ${o(1)}/><path d="M16 7.5c1 1.5 1 3.5 0 5" fill="none" ${o(1.3)}/>`,
      loan: `<path d="M2 7.5L10 3l8 4.5z" fill="#d8d4c8" ${o()}/><path d="M4 8.5v6.5M8 8.5v6.5M12 8.5v6.5M16 8.5v6.5" stroke="${K}" stroke-width="1.7"/><rect x="2" y="15.5" width="16" height="2.5" fill="#d8d4c8" ${o()}/>`,
      rights: `<path d="M6.5 18.5V3" stroke="#6a4a28" stroke-width="1.8"/><path d="M3.5 3.5h12l2 3-2 3h-12z" fill="#ffd34a" ${o()}/><path d="M8 6.5h5.5" stroke="${K}" stroke-width="1.3"/><path d="M1.5 18.5h13" stroke="#6cc04a" stroke-width="2"/>`,
      axe: `<path d="M13.5 3.5L4 16.5" stroke="#8a5a2e" stroke-width="2.3" stroke-linecap="round"/><path d="M11 3.5c2-2 5-2.3 7-.5-1 2.5-3 4.5-5.3 4.8z" fill="#b8bcc4" ${o()}/>`,
      brush: `<path d="M16.8 2.5c-2 1-6.5 6-8 8l1.5 1.5c2-1.5 7-6 8-8z" fill="#8a5a2e" ${o(1)}/><path d="M8.5 11c-2 0-3.5 1.2-3.5 3.2 0 1.5-1 2.5-2.5 3 4 .8 7.5-.3 7.5-4.2z" fill="#e84a3a" ${o()}/>`,
      size: `<rect x="5" y="5" width="10" height="10" fill="#8ed05a" ${o()}/><path d="M1.5 1.5l3 3M18.5 1.5l-3 3M1.5 18.5l3-3M18.5 18.5l-3-3" stroke="${K}" stroke-width="1.5" stroke-linecap="round"/>`,
      corner: `<path d="M2 12l8-4 8 4-8 4z" fill="#8ed05a" ${o()}/><path d="M10 8l0-5" stroke="${K}" stroke-width="1.4"/><circle cx="10" cy="8" r="2.2" fill="#ffd34a" ${o(1)}/>`,
      rotate_obj: `<path d="M4.5 10a5.5 5.5 0 0 1 9.8-3.4" fill="none" stroke="${K}" stroke-width="2.8" stroke-linecap="round"/><path d="M4.5 10a5.5 5.5 0 0 1 9.8-3.4" fill="none" stroke="#ffd34a" stroke-width="1.3" stroke-linecap="round"/><path d="M16.8 3.3l-.3 5.3-4.8-2.2z" fill="#ffd34a" ${o(1)}/><rect x="7" y="11" width="7" height="6" fill="#b8bcc4" ${o()}/>`,
      award: `<circle cx="10" cy="7.5" r="5.5" fill="#ffd34a" ${o()}/><path d="M6.5 11.5l-2 7 3-1.5 2 2 .5-6M13.5 11.5l2 7-3-1.5-2 2-.5-6" fill="#e84a3a" ${o(1)}/><path d="M10 4.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z" fill="#fff"/>`,
      money: `<rect x="1.5" y="5" width="17" height="10" rx="1" fill="#8ed05a" ${o()}/><circle cx="10" cy="10" r="2.8" fill="#dff5c8" ${o(1)}/><path d="M4 7.5v5M16 7.5v5" stroke="#3a8a3a" stroke-width="1.2"/>`,
      handyman: person(10, '#e84a3a', '#5a3a1a', '#e84a3a'),
      mechanic: person(10, '#3b5bb8', '#3b5bb8', '#6a6a6a'),
      security: person(10, '#2a2a3a', '#2a2a3a', '#2a2a3a'),
      entertainer: `<circle cx="10" cy="6.5" r="4.6" fill="#f0f0f0" ${o()}/><circle cx="6.5" cy="3" r="2" fill="#2a2a2a" ${o(0.8)}/><circle cx="13.5" cy="3" r="2" fill="#2a2a2a" ${o(0.8)}/><ellipse cx="8" cy="6.5" rx="1.3" ry="1.6" fill="#2a2a2a"/><ellipse cx="12" cy="6.5" rx="1.3" ry="1.6" fill="#2a2a2a"/><path d="M5 11.5h10l1 7H4z" fill="#f0f0f0" ${o()}/>`,
      litter: `<path d="M2 16.5h16" stroke="#6a6a6a" stroke-width="1.4"/><path d="M3.5 15.5l1-4 3 .8 1.5-2 2.5 3-1 2.2z" fill="#f4f0e6" ${o(1)}/><rect x="11.5" y="10.5" width="7" height="4" rx="1.5" fill="#e84a3a" ${o(1)} transform="rotate(-18 15 12.5)"/><circle cx="8" cy="5" r="1" fill="#8a5a2e"/><circle cx="12" cy="7" r=".8" fill="#8a5a2e"/>`,
      ice_cream: `<path d="M7 9.5l3 9 3-9z" fill="#e8b060" ${o()}/><circle cx="10" cy="7" r="3.8" fill="#ff9ac0" ${o()}/>`,
      burger: `<path d="M3 9a7 5 0 0 1 14 0z" fill="#e8a040" ${o()}/><rect x="2.5" y="9.5" width="15" height="2.5" fill="#6a3a1a" ${o(1)}/><path d="M3 12.5h14v1.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e8a040" ${o()}/>`,
      drink: `<path d="M5.5 5.5h9l-1.5 13h-6z" fill="#e84a3a" ${o()}/><path d="M11 5.5l2-4" stroke="${K}" stroke-width="1.4"/><path d="M6 9h8" stroke="#fff" stroke-width="1.2"/>`,
      balloon: `<ellipse cx="10" cy="7.5" rx="5" ry="6" fill="#e84a3a" ${o()}/><path d="M10 13.5c-1 2 1 3 0 5" fill="none" stroke="${K}" stroke-width="1"/><ellipse cx="8.2" cy="5.5" rx="1.2" ry="1.8" fill="#ff9a8a"/>`,
      umbrella: `<path d="M2 10a8 7 0 0 1 16 0c-1-1-3-1-4 0-1-1-3-1-4 0-1-1-3-1-4 0-1-1-3-1-4 0z" fill="#3b7dd8" ${o()}/><path d="M10 10v6.5a1.5 1.5 0 0 1-3 0" fill="none" ${o(1.3)}/>`,
      toilet: `<rect x="3" y="3" width="14" height="14" rx="2" fill="#dfe6f0" ${o()}/><circle cx="7" cy="6.5" r="1.3" fill="#3b5bb8"/><path d="M5.5 8.5h3v5h-3z" fill="#3b5bb8"/><circle cx="13" cy="6.5" r="1.3" fill="#e84a3a"/><path d="M13 8.5l2 5h-4z" fill="#e84a3a"/>`,
      speaker: `<path d="M3 7.5h3l5-4v13l-5-4H3z" fill="#b8bcc4" ${o()}/><path d="M13.5 7c1.3 1.8 1.3 4.2 0 6M15.5 5c2.4 2.8 2.4 7.2 0 10" fill="none" ${o(1.3)}/>`,
      music: `<path d="M7 15V4.5l9-2V13" fill="none" ${o(1.6)}/><ellipse cx="5.2" cy="15.3" rx="2.3" ry="1.8" fill="${K}"/><ellipse cx="14.2" cy="13.3" rx="2.3" ry="1.8" fill="${K}"/>`,
      question: `<circle cx="10" cy="10" r="7.6" fill="#ffd34a" ${o()}/><path d="M7.5 7.8a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7v.7" fill="none" stroke="${K}" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="14.8" r="1.2" fill="${K}"/>`,
      open_folder: `<path d="M2 5h6l1.5 2H18v10H2z" fill="#e8c860" ${o()}/><path d="M2 17l2.5-7H20L18 17z" fill="#f4dc80" ${o()}/>`,
      save: `<path d="M3 3h11.5L17 5.5V17H3z" fill="#3a8a4a" ${o()}/><rect x="6" y="3" width="7" height="5" fill="#dfe6f0" ${o(0.8)}/><rect x="5" y="11" width="10" height="6" fill="#f5f5f0" ${o(0.8)}/>`,
      quit: `<path d="M8 3H3v14h5" fill="none" ${o(1.6)}/><path d="M7.5 10h10M14 6.5l3.5 3.5-3.5 3.5" fill="none" stroke="#e84a3a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      fast: `<path d="M1.5 5l6 5-6 5zM7.5 5l6 5-6 5zM13.5 5l5 5-5 5z" fill="#ff8a5a" ${o(1)}/>`,
    };
    return { set: set, K: K, o: o };
  }

  /** The classic set: A's icons, the stroke24 names A never drew, and the alias table. */
  function classicIcons() {
    var a = aIcons(), set = a.set, K = a.K, o = a.o, svg = {}, n;
    for (n in set) svg[n] = set[n];
    // A's "land" is the terrain tool; this game's "land" is the land-rights flag
    svg.hills = set.land;
    svg.land = set.rights;
    var flip = function (s) { return '<g transform="translate(20 0) scale(-1 1)">' + s + '</g>'; };
    var dbl = function (d) {
      return '<path d="' + d + '" fill="none" stroke="' + K + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
    };
    // new icons in A's manner, for names only this game has
    var add = {
      menu: '<rect x="3" y="3.5" width="14" height="3.2" rx=".6" fill="#f2efe6" ' + o() + '/><rect x="3" y="8.4" width="14" height="3.2" rx=".6" fill="#f2efe6" ' + o() + '/><rect x="3" y="13.3" width="14" height="3.2" rx=".6" fill="#f2efe6" ' + o() + '/>',
      chevDown: dbl('M5 7.5l5 5 5-5'),
      chevUp: dbl('M5 12.5l5-5 5 5'),
      bug: '<path d="M5.5 9.5l-3-2M5 13h-3M5.5 16l-3 2M14.5 9.5l3-2M15 13h3M14.5 16l3 2" stroke="' + K + '" stroke-width="1.3" stroke-linecap="round"/>' +
        '<ellipse cx="10" cy="12.5" rx="4.6" ry="5.6" fill="#e84a3a" ' + o() + '/><circle cx="10" cy="5.2" r="2.6" fill="#3a3a3a" ' + o() + '/><path d="M10 7.2v10.8" stroke="' + K + '" stroke-width="1"/><circle cx="8" cy="11" r="1" fill="' + K + '"/><circle cx="12.2" cy="14" r="1" fill="' + K + '"/>',
      lock: '<path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="' + K + '" stroke-width="3"/><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="#b8bcc4" stroke-width="1.4"/>' +
        '<rect x="4" y="8.5" width="12" height="9.5" rx="1" fill="#f2c230" ' + o() + '/><circle cx="10" cy="12.4" r="1.4" fill="' + K + '"/><path d="M10 13v2.4" stroke="' + K + '" stroke-width="1.4"/>',
      cube: '<path d="M10 2.2l7.5 4-7.5 4-7.5-4z" fill="#f4e2b8" ' + o() + '/><path d="M2.5 6.2v8.2l7.5 4v-8.2z" fill="#c89458" ' + o() + '/><path d="M17.5 6.2v8.2l-7.5 4v-8.2z" fill="#9a6a34" ' + o() + '/>',
      rotCCW: flip(set.rotate),
      mute: '<path d="M3 7.5h3l5-4v13l-5-4H3z" fill="#b8bcc4" ' + o() + '/><path d="M13 7.5l5 5M18 7.5l-5 5" stroke="' + K + '" stroke-width="3.2" stroke-linecap="round"/><path d="M13 7.5l5 5M18 7.5l-5 5" stroke="#e84a3a" stroke-width="1.5" stroke-linecap="round"/>',
      ticket: '<path d="M2 5.5h16v3a1.6 1.6 0 0 0 0 3v3H2v-3a1.6 1.6 0 0 0 0-3z" fill="#ffd34a" ' + o() + '/><path d="M13 6v8.5" stroke="' + K + '" stroke-width="1" stroke-dasharray="1.3 1.2"/><path d="M5 8.5h5M5 11.5h4" stroke="#b8860b" stroke-width="1.3"/>',
      smile: '<circle cx="10" cy="10" r="7.6" fill="#ffd34a" ' + o() + '/><circle cx="7.4" cy="8" r="1.2" fill="' + K + '"/><circle cx="12.6" cy="8" r="1.2" fill="' + K + '"/><path d="M6.3 11.4c1 2.2 2.3 3 3.7 3s2.7-.8 3.7-3" fill="none" stroke="' + K + '" stroke-width="1.5" stroke-linecap="round"/>',
      heart: '<path d="M10 17.5S2.5 12.8 2.5 7.6a3.8 3.8 0 0 1 7.5-1.1 3.8 3.8 0 0 1 7.5 1.1c0 5.2-7.5 9.9-7.5 9.9z" fill="#e84a3a" ' + o() + '/><ellipse cx="6.4" cy="7.2" rx="1.2" ry="1.7" fill="#ff9a8a"/>',
      firstaid: '<path d="M7.5 5V3.2h5V5" fill="none" stroke="' + K + '" stroke-width="1.4"/><rect x="2.5" y="5" width="15" height="12" rx="1.5" fill="#f4f0e6" ' + o() + '/><path d="M10 7.6v7M6.5 11.1h7" stroke="#e84a3a" stroke-width="2.8"/>',
      keyboard: '<rect x="1.5" y="5" width="17" height="10.5" rx="1" fill="#d8d4c8" ' + o() + '/>' +
        '<path d="M4 8h1.6M7 8h1.6M10 8h1.6M13 8h3M4 10.6h3M8.4 10.6h1.6M11.4 10.6h1.6M14.4 10.6h1.6M6 13h8" stroke="#5a5650" stroke-width="1.4"/>',
      roller: '<path d="M15.5 5.5h2v4.5H10v3" fill="none" stroke="' + K + '" stroke-width="1.6" stroke-linejoin="round"/><rect x="2.5" y="3" width="13" height="5" rx="1.2" fill="#6cc04a" ' + o() + '/><path d="M4.5 5.5h9" stroke="#a8e488" stroke-width="1"/><rect x="8.6" y="12.5" width="2.8" height="6" rx=".8" fill="#8a5a2e" ' + o(0.9) + '/>',
      noentry: '<circle cx="10" cy="10" r="7.6" fill="#e84a3a" ' + o() + '/><rect x="4.6" y="8.4" width="10.8" height="3.2" fill="#fff" ' + o(0.8) + '/>',
      signpost: '<path d="M9.2 18.5V2.5" stroke="' + K + '" stroke-width="3"/><path d="M9.2 18.5V2.5" stroke="#8a5a2e" stroke-width="1.5"/><path d="M3 3.5h11l3 2.5-3 2.5H3z" fill="#f4e2b8" ' + o() + '/><path d="M17 10.5H6.5l-3 2.5 3 2.5H17z" fill="#8ed05a" ' + o() + '/>',
      waitBoard: '<path d="M10 12v6.5M6.5 18.5h7" stroke="' + K + '" stroke-width="1.8"/><rect x="2.5" y="2.5" width="15" height="10" rx="1" fill="#2a3a4a" ' + o() + '/><circle cx="10" cy="7.5" r="3.3" fill="#fff38a" ' + o(1) + '/><path d="M10 5.6v2l1.4 1" fill="none" stroke="' + K + '" stroke-width="1" stroke-linecap="round"/>',
      'ride.thrill': '<path d="M4.5 18.5h11" stroke="' + K + '" stroke-width="2.2" stroke-linecap="round"/><rect x="8.6" y="2.5" width="2.8" height="16" fill="#b8bcc4" ' + o() + '/><rect x="5" y="9" width="10" height="4" rx="1" fill="#e84a3a" ' + o() + '/><circle cx="10" cy="2.6" r="1.6" fill="#ffd34a" ' + o(0.9) + '/>',
      'ride.transport': '<path d="M1.5 17.5h17" stroke="' + K + '" stroke-width="1.4"/><rect x="2.5" y="6" width="10" height="8" rx="1" fill="#3b7dd8" ' + o() + '/><rect x="12.5" y="9" width="5" height="5" fill="#e84a3a" ' + o() + '/>' +
        '<rect x="4.2" y="7.6" width="3" height="2.6" fill="#bfe2ff" ' + o(0.8) + '/><rect x="8" y="7.6" width="3" height="2.6" fill="#bfe2ff" ' + o(0.8) + '/><circle cx="5.5" cy="15" r="1.8" fill="#3a3a3a" ' + o(1) + '/><circle cx="10" cy="15" r="1.8" fill="#3a3a3a" ' + o(1) + '/><circle cx="15" cy="15" r="1.8" fill="#3a3a3a" ' + o(1) + '/>',
      s_bend_r: flip(set.s_bend),
    };
    for (n in add) svg[n] = add[n];
    // stroke24 name -> classic name, where they differ
    var alias = {
      load: 'open_folder', warn: 'warning', pencil: 'rename', zoomIn: 'zoom_in', zoomOut: 'zoom_out', rotCW: 'rotate',
      eye: 'view', globe: 'lang', target: 'locate', sound: 'speaker', coin: 'finance', bank: 'loan', trophy: 'award',
      bell: 'messages', flask: 'research', door: 'entrance', ride: 'rides', 'ride.list': 'rides', 'ride.gentle': 'flat_ride',
      food: 'burger', terrain: 'hills', bulldoze: 'demolish', restroom: 'toilet', landmark: 'statue', cloudSun: 'partly',
      'tk.s': 'straight', 'tk.l1': 'curve_l_small', 'tk.r1': 'curve_r_small', 'tk.l2': 'curve_l', 'tk.r2': 'curve_r',
      'tk.l3': 'curve_l_large', 'tk.r3': 'curve_r_large', 'tk.xl': 's_bend', 'tk.xr': 's_bend_r', 'tk.s0': 'level',
      'tk.s2': 'slope_up', 'tk.s6': 'steep_up', 'tk.s-2': 'slope_down', 'tk.s-6': 'steep_down',
    };
    return { set: 'color20', viewBox: '0 0 20 20', stroke: false, svg: svg, alias: alias };
  }

  // ------------------------------------------------------------ logo
  // A's title logo: a coaster line over a ground rule with three cars
  // running round it; the game's name is the title text under it.
  var LOGO_TRACK = 'M8 118 L70 118 C96 118 104 22 150 18 C188 15 192 44 204 76 C216 108 238 122 262 104 ' +
    'C286 86 300 52 282 38 C264 26 244 48 262 68 C282 90 322 112 360 96 C398 80 404 50 440 50 ' +
    'C478 50 486 100 524 108 C556 114 580 92 606 96 L712 96';
  function logoSVG() {
    var supports = [[96, 118, 70], [118, 118, 42], [140, 118, 22], [168, 118, 20], [196, 118, 58], [330, 118, 108],
      [410, 118, 58], [440, 118, 50], [470, 118, 58], [560, 118, 104], [620, 118, 96], [680, 118, 96]];
    var sup = supports.map(function (s) {
      return '<path d="M' + s[0] + ' ' + s[1] + 'V' + (s[2] + 3) + '" stroke="#6a5a4a" stroke-width="2.4"/><path d="M' + (s[0] - 6) + ' ' + s[1] + 'l6 -10 6 10" fill="none" stroke="#6a5a4a" stroke-width="1.2"/>';
    }).join('');
    var car = function (col, begin) {
      return '<g><rect x="-9" y="-11" width="18" height="9" rx="2.5" fill="' + col + '" stroke="#2a0e04" stroke-width="1.2"/>' +
        '<circle cx="-4" cy="-13" r="2.6" fill="#f2c9a0" stroke="#2a0e04" stroke-width=".8"/><circle cx="4" cy="-13" r="2.6" fill="#f2c9a0" stroke="#2a0e04" stroke-width=".8"/>' +
        '<animateMotion dur="7s" repeatCount="indefinite" rotate="auto" begin="' + begin + 's" calcMode="spline" keyPoints="0;0.22;0.48;1" keyTimes="0;0.5;0.72;1" keySplines=".5 0 .5 1;.4 0 .6 1;.3 0 .7 1"><mpath href="#clsLogoTrack"/></animateMotion></g>';
    };
    return '<svg class="cls-logo" viewBox="0 0 720 128" width="720" height="128" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<path d="M0 118H720" stroke="#6a5a4a" stroke-width="3"/>' + sup +
      '<path id="clsLogoTrack" d="' + LOGO_TRACK + '" fill="none" stroke="#2a0e04" stroke-width="9" stroke-linejoin="round"/>' +
      '<path d="' + LOGO_TRACK + '" fill="none" stroke="#e8e2d4" stroke-width="5" stroke-linejoin="round"/>' +
      '<path d="' + LOGO_TRACK + '" fill="none" stroke="#b8261a" stroke-width="2.2" stroke-dasharray="2 5" stroke-linejoin="round"/>' +
      car('#ffd23a', -0.3) + car('#3b7dd8', -0.15) + car('#e84a3a', 0) + '</svg>';
  }

  // ------------------------------------------------------------ stylesheet
  // Every rule is scoped under html[data-skin="classic"] ('@' below). The
  // tokens of src/style.css carry most of it; the rules restyle what is
  // built differently: A's 18 px gradient title bar, bevelled buttons and
  // tabs, inset fields, the dark toolbar and status strip, the title screen.
  var SCOPE = 'html[data-skin="classic"]';
  var BEVEL_UP = 'var(--wb-hi) #3a3028 #3a3028 var(--wb-hi)', BEVEL_DOWN = '#3a3028 var(--wb-hi) var(--wb-hi) #3a3028';
  var INSET = '#4a4036 var(--wb-hi) var(--wb-hi) #4a4036';
  var winTokens = '--paper:var(--wb);--paper-2:var(--wb);--paper-3:var(--wtab);--line:var(--wb-lo);--frame:#120e0a;' +
    '--head-bg:linear-gradient(var(--wc-hi),var(--wc) 55%,var(--wc-lo));--head-bg-focus:var(--head-bg);' +
    '--row-sel:var(--wc);--teal:var(--wc);--sel-soft-bg:rgba(255,255,255,.55)';
  var accentRules = Object.keys(CLASSIC_ACCENTS).map(function (id) { return '@ #' + id + '{' + winVars(CLASSIC_ACCENTS[id]) + '}'; });
  var CSS = [
    // ---- tokens
    '@{' + winVars(BASE) + ';' + winTokens + ';' +
      '--page-bg:#0d1016;--inset-bg:rgba(255,255,255,.5);--ink:#1c1712;--ink-soft:#4a4036;' +
      '--accent:#c0501e;--accent-dark:#8c2a14;--teal-dark:#1e3a64;--sun:#ffd34a;--ok:#4aa83a;--warn:#f2b230;--warn-ink:#8a5a00;--bad:#d0402a;--bad-dark:#8a1e10;' +
      '--hover-bg:rgba(255,255,255,.45);--row-hover:rgba(255,255,255,.55);--tab-hover:var(--wb);--row-odd:rgba(0,0,0,.035);--sel-ink:#fff;--sel-soft-ink:#f4ecd8;--focus-ring:rgba(80,140,220,.5);' +
      '--radius:0px;--win-radius:0px;--tab-radius:4px 4px 0 0;--btn-radius:0px;--bar-radius:2px;--tb-btn-radius:0px;--sb-radius:0px;--group-radius:0px;--box-radius:0px;' +
      '--field-radius:0px;--tabs-radius:0px;--wtab-radius:0px;--swatch-radius:0px;--pill-radius:0px;--tip-radius:0px;--key-radius:2px;--note-radius:0px;--modal-radius:0px;' +
      '--badge-radius:0px;--ticker-radius:0px;--card-radius:0px;--row-radius:0px;--thumb-radius:0px;' +
      '--shadow:0 5px 18px rgba(0,0,0,.5);--shadow-sm:0 2px 8px rgba(0,0,0,.45);--win-shadow:0 5px 18px rgba(0,0,0,.5);--win-border:1px solid #120e0a;' +
      '--bevel-hi:var(--wb-hi);--bevel-lo:#3a3028;--inset-shadow:inset 1px 1px 0 rgba(0,0,0,.12);' +
      '--head-h:18px;--head-ink:#fff;--head-text-shadow:1px 1px 0 rgba(0,0,0,.65);--head-rule:1px solid #120e0a;' +
      '--btn-face:linear-gradient(var(--wb-hi),var(--wbtn) 40%);--btn-face-hover:var(--btn-face);--btn-face-down:var(--wb-lo);--btn-line:#3a3028;--btn-line-hover:#3a3028;--btn-ink:var(--ink);' +
      '--btn-primary-face:linear-gradient(#f4c060,#c07428 60%);--btn-primary-hover:linear-gradient(#f8d070,#cc8030 60%);--btn-primary-line:#4a2208;' +
      '--btn-danger-face:linear-gradient(#f4a090,#d0503a 60%);--btn-danger-hover:linear-gradient(#f8b0a0,#da5a44 60%);--btn-danger-line:#5a1208;' +
      '--field-bg:#fbf8f0;--spin-hover:var(--wb-hi);--switch-off:#fbf8f0;--bar-track:#2a241c;--swatch-line:rgba(0,0,0,.6);' +
      '--bar-bg:#3b3329;--bar-glow:inset 1px 1px 0 rgba(255,255,255,.1);--tb-ink:#fff6dc;--tb-active-bg:linear-gradient(#584c3f,#6c5f51);--tb-active-ink:#fff6dc;--cash-ink:#ffe68a;' +
      '--dark-ink:#fff4d8;--ticker-bg:rgba(34,29,22,.93);--ticker-hover:rgba(48,40,30,.97);--tip-bg:#fffbe4;' +
      '--note-bg:rgba(120,26,16,.95);--note-line:#000;--note-good-bg:rgba(28,92,36,.95);--note-good-line:#000;--note-info-bg:rgba(34,29,22,.95);--note-info-line:#000;' +
      '--paused-bg:linear-gradient(#e0604a,#a8301e);--paused-line:#5a1208;--modal-veil:rgba(8,6,4,.38);' +
      '--chart-bg:#10141a;--chart-ink:#a9b4c2;--chart-grid:rgba(255,255,255,.09);' +
      '--soft-row-bg:rgba(255,255,255,.35);--soft-card-bg:rgba(255,255,255,.4);--row-sel:var(--wc)}',
    '@ .win,@ .modal-box,@ .title-card{' + winTokens + '}',
    accentRules.join('\n'),
    // ---- windows
    '@ .win{box-shadow:0 5px 18px rgba(0,0,0,.5),inset 1px 1px 0 var(--wb-hi),inset -1px -1px 0 var(--wb-lo)}',
    '@ .win.focused{box-shadow:0 6px 22px rgba(0,0,0,.6),inset 1px 1px 0 var(--wb-hi),inset -1px -1px 0 var(--wb-lo)}',
    '@ .win-head{gap:4px;padding:0 2px 0 6px;cursor:move}',
    '@ .win:not(.focused) .win-head{filter:saturate(.7) brightness(.92)}',
    '@ .win-icon{display:none}',
    '@ .win-title{font-size:inherit;font-weight:bold}',
    '@ .win-close{width:15px;height:14px;border-radius:0;background:linear-gradient(#e0604a,#a8301e);border:1px solid;border-color:#ff9a86 #5a1208 #5a1208 #ff9a86}',
    '@ .win-close:hover{background:linear-gradient(#f07058,#b83a26)}',
    '@ .win-close:active{border-color:#5a1208 #ff9a86 #ff9a86 #5a1208}',
    '@ .win-close svg{width:11px;height:11px}',
    '@ .win-tabs{align-items:flex-end;gap:2px;padding:3px 4px 0;background:linear-gradient(var(--wb-lo),var(--wb) 140%);border-bottom:1px solid var(--wb-lo)}',
    '@ .win-tab{min-width:31px;height:25px;padding:0 7px;background:var(--wtab);color:var(--ink);font-weight:normal;border:1px solid;border-bottom:none;border-color:var(--wb-hi) var(--wb-lo) var(--wb-lo) var(--wb-hi);opacity:.85}',
    '@ .win-tab:hover{background:var(--wtab);color:var(--ink);opacity:1}',
    '@ .win-tab.active{background:var(--wb);color:var(--ink);height:28px;opacity:1;box-shadow:none;margin-bottom:-1px;position:relative;z-index:1;font-weight:bold}',
    '@ .win-tab .icon{width:20px;height:20px}',
    '@ .win-body{padding:6px;gap:5px}',
    // ---- widgets
    '@ .w-row{gap:5px}@ .w-col{gap:5px}',
    '@ .w-group{gap:4px;padding:4px 6px 6px;background:transparent;border:1px solid var(--wb-lo);box-shadow:1px 1px 0 var(--wb-hi),inset 1px 1px 0 var(--wb-hi)}',
    '@ .w-group-title{font-size:10px;font-weight:bold;letter-spacing:0;text-transform:none;color:#3a3028}',
    '@ .w-label.soft,@ .w-note{font-size:10px;color:#4a4036}',
    '@ .w-kv{min-height:16px}',
    '@ .w-btn{min-height:21px;padding:1px 9px;gap:4px;font-weight:normal;border:1px solid;border-color:' + BEVEL_UP + ';box-shadow:0 0 0 1px rgba(0,0,0,.08)}',
    '@ .w-btn:hover:not(:disabled){border-color:' + BEVEL_UP + ';filter:brightness(1.05)}',
    '@ .w-btn:active:not(:disabled),@ .w-btn.active{transform:none;background:var(--wb-lo);color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.5);border-color:' + BEVEL_DOWN + '}',
    '@ .w-btn.small{min-height:19px;padding:0 6px;font-size:inherit}',
    '@ .w-btn.primary{font-weight:bold;border-color:#ffd898 #4a2208 #4a2208 #ffd898;text-shadow:1px 1px 0 rgba(0,0,0,.5)}',
    '@ .w-btn.danger{border-color:#ffc0b0 #5a1208 #5a1208 #ffc0b0;text-shadow:1px 1px 0 rgba(0,0,0,.5)}',
    '@ .w-btn:disabled{filter:grayscale(.6)}',
    '@ .w-ibtn{width:30px;height:30px;background:var(--btn-face);border:1px solid;border-color:' + BEVEL_UP + '}',
    '@ .w-ibtn:hover:not(:disabled){background:var(--btn-face);color:var(--ink);filter:brightness(1.06)}',
    '@ .w-ibtn.active,@ .w-ibtn:active:not(:disabled){background:var(--wb-lo);color:#fff;border-color:' + BEVEL_DOWN + '}',
    '@ .w-ibtn.active .icon,@ .w-ibtn:active .icon{transform:translate(1px,1px)}',
    // a toggle is A's square check box
    '@ .w-toggle{gap:5px;min-height:18px}',
    '@ .w-switch{width:13px;height:13px;border-radius:0;background:#fbf8f0;box-shadow:inset 1px 1px 0 rgba(0,0,0,.12);border:1px solid;border-color:' + INSET + ';transition:none}',
    '@ .w-switch-knob{left:2px;top:2px;width:7px;height:7px;border-radius:0;background:#2a2a2a;box-shadow:none;transition:none;visibility:hidden}',
    '@ .w-toggle.on .w-switch{background:#fbf8f0}',
    '@ .w-toggle.on .w-switch-knob{transform:none;visibility:visible}',
    '@ .w-tabs{gap:2px;padding:0;background:transparent}',
    '@ .w-tab{min-height:21px;padding:1px 8px;font-weight:normal;color:var(--ink);background:var(--btn-face);border:1px solid;border-color:' + BEVEL_UP + '}',
    '@ .w-tab:hover{color:var(--ink);filter:brightness(1.05)}',
    '@ .w-tab.active{background:var(--wb-lo);color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.5);box-shadow:none;border-color:' + BEVEL_DOWN + '}',
    '@ .w-select,@ .w-text{height:20px;padding:0 5px;border:1px solid;border-color:' + INSET + ';background-color:#fbf8f0}',
    '@ .w-select{padding-right:20px;background:linear-gradient(#3a3028,#3a3028) no-repeat right 15px top 0/1px 100%,var(--select-arrow) no-repeat right 3px center,linear-gradient(var(--wbtn),var(--wbtn)) no-repeat right 0 top 0/15px 100%,#fbf8f0}',
    '@ .w-select:focus,@ .w-text:focus{border-color:' + INSET + ';box-shadow:0 0 0 2px var(--focus-ring)}',
    '@ .w-spin{border:0;background:transparent;overflow:visible;gap:0}',
    '@ .w-spin-btn{width:17px;height:20px;background:var(--wbtn);color:var(--ink);border:1px solid;border-color:' + BEVEL_UP + '}',
    '@ .w-spin-btn:hover:not(:disabled){background:var(--wbtn);filter:brightness(1.06)}',
    '@ .w-spin-btn:active:not(:disabled){background:var(--wb-lo);color:#fff;border-color:' + BEVEL_DOWN + '}',
    '@ .w-spin-val{height:20px;line-height:18px;min-width:48px;padding:0 5px;background:#fbf8f0;border:1px solid;border-color:' + INSET + '}',
    '@ .wtb-c .w-spin-btn{width:16px;height:18px}@ .wtb-c .w-spin-val{height:18px;line-height:16px}',
    '@ .w-slider{accent-color:var(--wc)}',
    '@ .w-swatch{border-radius:0;box-shadow:none}@ .w-swatch.active{outline:2px solid #ffe14a;outline-offset:0}',
    '@ .w-bar{border-radius:0;border:1px solid;border-color:' + INSET + ';box-shadow:none}',
    '@ .w-bar-fill{border-radius:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(0,0,0,.2)}',
    '@ .w-list,@ .wtb,@ .w-chart,@ .w-viewport-wrap{border:1px solid;border-color:' + INSET + ';box-shadow:inset 1px 1px 0 rgba(0,0,0,.12)}',
    '@ .w-list-row.sel,@ .w-list.clickable .w-list-row.sel:hover,@ .wtb-row.sel,@ .wtb.clickable .wtb-row.sel:hover{color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.4)}',
    '@ .wtb-head{background:rgba(0,0,0,.08);border-bottom:1px solid var(--wb-lo);font-size:inherit;font-weight:bold;color:#3a3028}',
    '@ .wtb-foot{background:rgba(0,0,0,.06);border-top:1px solid var(--wb-lo)}',
    '@ .w-table-row.head{font-size:inherit;color:#3a3028}',
    // ---- toolbar: the groups in one 40 px row, A's left / middle / right
    '@ #toolbar{display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:flex-start;gap:4px;padding:4px}',
    '@ .tb-side{display:contents}',
    '@ .tb-group{gap:1px;padding:2px;border:1px solid #16120e;box-shadow:0 2px 8px rgba(0,0,0,.45),inset 1px 1px 0 rgba(255,255,255,.1)}',
    '@ .tb-group[data-group="system"]{order:1}@ .tb-group[data-group="view"]{order:2}@ .tb-group[data-group="speed"]{order:3}',
    '@ .tb-group[data-group="build"]{order:4;margin-left:auto;margin-right:auto}',
    '@ .tb-group[data-group="manage"]{order:5}@ .tb-group[data-group="info"]{order:6}@ .tb-group[data-group="misc"]{order:7}',
    '@ .tb-btn{min-width:34px;height:30px;padding:0 5px;color:var(--tb-ink);background:linear-gradient(#978874,#776a5c);border:1px solid;border-color:#c7b8a2 #342c23 #342c23 #c7b8a2;box-shadow:inset 1px 1px 0 rgba(255,255,255,.14);transition:none}',
    '@ .tb-btn:hover{background:linear-gradient(#a59682,#85776a);color:var(--tb-ink)}',
    '@ .tb-btn:active,@ .tb-btn.active{transform:none;background:linear-gradient(#584c3f,#6c5f51);color:var(--tb-ink);border-color:#342c23 #c7b8a2 #c7b8a2 #342c23;box-shadow:inset 1px 1px 2px rgba(0,0,0,.4)}',
    '@ .tb-btn.active .icon,@ .tb-btn:active .icon{transform:translate(1px,1px)}',
    '@ .tb-text{font-size:11px;font-weight:bold;color:#fff;text-shadow:1px 1px 0 #000;letter-spacing:0}',
    // ---- status strip: full width at the bottom, slots sunk into it
    '@ #bottombar{padding:0;gap:4px}',
    // (on a narrow page the advisor chips and the date take a second row rather than being cut)
    '@ #statusbar{width:100%;max-width:none;min-height:26px;flex-wrap:wrap;justify-content:flex-start;align-items:center;gap:2px 3px;padding:2px 4px;border:0;border-top:1px solid #a89a86;' +
      'background:linear-gradient(#5d5244,#463d33);box-shadow:0 -1px 0 #16120e}',
    '@ .sb-item{height:20px;padding:0 8px;gap:5px;font-weight:bold;color:#f4ecd8;background:#29231c;border:1px solid;border-color:#16120e #7a6c5a #7a6c5a #16120e;flex:none}',
    '@ button.sb-item:hover{background:#3a3128}',
    '@ .sb-item .icon{color:#f4ecd8}',
    '@ .sb-cash .sb-text{color:#ffe68a;min-width:76px;text-align:right}',
    '@ .sb-item.sb-bad,@ .sb-item.sb-bad .icon,@ .sb-cash.sb-bad .sb-text{color:#ff8a7a}',
    '@ .sb-item.sb-warn,@ .sb-item.sb-warn .icon{color:#ffd070}',
    '@ .sb-item[data-sb="date"],@ .sb-item[data-sb="weather"]{order:10}',
    '@ .sb-item[data-sb="ratingMeter"]{margin-left:-4px;padding-left:4px}',
    '@ .sb-meter{width:92px;height:9px;border-radius:0;background:#120e0a;box-shadow:none;border:1px solid #000}',
    '@ .sb-meter i{border-radius:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}',
    '@ #advisor{order:5;flex:1 0 auto;justify-content:flex-end;flex-wrap:wrap;gap:2px 3px;padding:0;margin:0;border:0}',
    '@ .adv-chip{height:20px;padding:0 8px 0 5px;gap:4px;font-size:inherit;font-weight:bold;color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.6);animation:none;' +
      'background:linear-gradient(#e0a040,#a8601e);border:1px solid;border-color:#ffd898 #4a2208 #4a2208 #ffd898}',
    '@ .adv-chip:hover{background:linear-gradient(#f4c060,#c07428)}',
    '@ .adv-chip.adv-bad{color:#fff;background:linear-gradient(#e0604a,#a8301e);border-color:#ff9a86 #5a1208 #5a1208 #ff9a86}',
    '@ .adv-chip.adv-bad:hover{background:linear-gradient(#f07058,#b83a26)}',
    '@ .adv-chip .icon{width:15px;height:15px}',
    // ---- floating labels
    '@ #ticker{border:1px solid #000;font-weight:normal;box-shadow:0 3px 10px rgba(0,0,0,.4),inset 1px 1px 0 rgba(255,255,255,.12)}',
    '@ .ticker-go{border-radius:0;background:transparent}',
    '@ #paused{height:24px;font-weight:bold;letter-spacing:0;text-shadow:1px 1px 0 rgba(0,0,0,.6);border:1px solid;border-color:#ff9a86 #5a1208 #5a1208 #ff9a86;animation:none}',
    '@ #paused:hover{background:linear-gradient(#f07058,#b83a26)}',
    '@ .toast{font-weight:normal;padding:5px 12px;background:rgba(34,29,22,.93);color:#fff4d8;border:1px solid #000;box-shadow:0 3px 10px rgba(0,0,0,.4),inset 1px 1px 0 rgba(255,255,255,.12)}',
    '@ .toast-error{background:rgba(120,26,16,.95);color:#fff;border-color:#000}@ .toast-good{background:rgba(28,92,36,.95);color:#fff;border-color:#000}',
    '@ #tooltip{font-weight:normal;font-size:inherit;padding:3px 7px;color:#1c1712;background:#fffbe4;border:1px solid #3a3020;box-shadow:2px 2px 0 rgba(0,0,0,.3)}',
    '@ #tooltip .tip-key{background:#f0e6c8;border-color:#8a7a5a;color:#1c1712}',
    '@ #tooltip-tool{font-size:inherit;background:rgba(34,29,22,.93);border:1px solid #000;box-shadow:2px 2px 0 rgba(0,0,0,.3)}',
    '@ .cursor-note{font-size:inherit;font-weight:bold;box-shadow:0 3px 10px rgba(0,0,0,.4)}',
    '@ #errbadge{border:1px solid #000}',
    // ---- modal: a small window of its own
    '@ .modal-box{padding:0 12px 10px;gap:8px;background:var(--wb);border:1px solid #120e0a;box-shadow:0 6px 22px rgba(0,0,0,.6),inset 1px 1px 0 var(--wb-hi),inset -1px -1px 0 var(--wb-lo)}',
    '@ .modal-title{margin:0 -12px;padding:0 6px;height:18px;line-height:18px;font-size:inherit;font-weight:bold;color:#fff;text-shadow:1px 1px 0 rgba(0,0,0,.65);' +
      'background:linear-gradient(var(--wc-hi),var(--wc) 55%,var(--wc-lo));border-bottom:1px solid #120e0a}',
    '@ .modal-buttons{justify-content:center;gap:10px}@ .modal-buttons .w-btn{min-width:76px}',
    // ---- title: A's logo and button bar over the live park
    '@ #title{background:radial-gradient(ellipse at 50% 58%,rgba(0,0,0,0) 38%,rgba(6,5,4,.62) 100%),linear-gradient(rgba(8,12,28,.62),rgba(8,12,28,0) 38%,rgba(0,0,0,0) 72%,rgba(6,5,4,.55))}',
    '@ .title-card:not(.scn-wide):not(.scn-mid){position:absolute;inset:0;width:auto;padding:3.5vh 12px 30px;gap:10px;justify-content:space-between;align-items:center;' +
      'background:none;border:0;box-shadow:none;color:#fff8e4;pointer-events:none}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) > *{pointer-events:auto}',
    '@ .title-logo{width:720px;max-width:96vw;padding:0;border:0;border-image:none;pointer-events:none!important}',
    '@ .scn-logo{margin:0}',
    '@ .scn-logo svg.cls-logo{display:block;width:100%;height:auto;margin-bottom:-40px;filter:drop-shadow(0 4px 6px rgba(0,0,0,.55))}',
    '@ .title-name{position:relative;font:900 clamp(26px,6.2vw,60px)/1.1 "Trebuchet MS","Arial Black",var(--font);letter-spacing:1px;white-space:nowrap;' +
      'background:linear-gradient(#fffbd0 8%,#ffd23a 48%,#ff8a1a 60%,#ffb43a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;' +
      'filter:drop-shadow(2px 0 0 #3a1004) drop-shadow(-2px 0 0 #3a1004) drop-shadow(0 2px 0 #3a1004) drop-shadow(0 -2px 0 #3a1004) drop-shadow(0 5px 0 #2a0a02) drop-shadow(0 8px 10px rgba(0,0,0,.6))}',
    '@:lang(zh) .title-name{letter-spacing:6px}',
    '@ .title-sub{margin-top:8px;font:italic bold 14px var(--font);color:#ffe9a8;text-shadow:1px 1px 0 #000,0 0 8px rgba(0,0,0,.8);letter-spacing:1px}',
    '@:lang(zh) .title-sub{font-style:normal}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons{flex-direction:row;flex-wrap:wrap;justify-content:center;gap:6px;padding:7px;max-width:calc(100vw - 16px);margin-top:auto;' +
      'background:linear-gradient(rgba(70,58,44,.9),rgba(44,36,27,.93));border:2px solid;border-color:#c7b8a2 #2a2219 #2a2219 #c7b8a2;box-shadow:0 10px 34px rgba(0,0,0,.6),inset 1px 1px 0 rgba(255,255,255,.12)}',
    '@ .title-buttons .scn-two{display:contents}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn{width:108px;height:80px;min-height:0;padding:0 4px;flex-direction:column;gap:6px;font:bold 13px/1.15 var(--font);color:#fff6dc;text-shadow:1px 1px 0 #000;' +
      'background:linear-gradient(#9c8c76,#6e6152);border:1px solid;border-color:#d8c8ae #2e271f #2e271f #d8c8ae;box-shadow:inset 1px 1px 0 rgba(255,255,255,.15)}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn:hover:not(:disabled){background:linear-gradient(#c6ad7c,#8e7250);color:#ffeb8a;filter:none}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn:active:not(:disabled){background:linear-gradient(#5a4c3c,#6e6152);border-color:#2e271f #d8c8ae #d8c8ae #2e271f}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn.primary{background:linear-gradient(#e0a040,#a8601e);border-color:#ffd898 #4a2208 #4a2208 #ffd898}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn.primary:hover:not(:disabled){background:linear-gradient(#f4c060,#c07428)}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn .icon{width:36px;height:36px;filter:drop-shadow(1px 2px 0 rgba(0,0,0,.45))}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-foot{font-size:11px;color:rgba(255,246,220,.82);text-shadow:1px 1px 0 #000}',
    '@ .title-card:not(.scn-wide):not(.scn-mid) .title-ver{position:absolute;left:12px;bottom:8px;margin:0;opacity:1}',
    '@ .title-card.scn-wide,@ .title-card.scn-mid{background:var(--wb);border:1px solid #120e0a;box-shadow:0 6px 22px rgba(0,0,0,.6),inset 1px 1px 0 var(--wb-hi),inset -1px -1px 0 var(--wb-lo)}',
    '@ .scn-head-title{color:#3a3028}',
    '@media (max-width:900px){@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn{width:88px;height:66px;gap:4px}@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn .icon{width:30px;height:30px}}',
    '@media (max-width:640px){@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons{gap:4px;padding:5px}' +
      '@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn{width:68px;height:52px;gap:2px;font-size:11px}@ .title-card:not(.scn-wide):not(.scn-mid) .title-buttons .w-btn .icon{width:24px;height:24px}' +
      '@ .tb-btn{min-width:30px;height:28px;padding:0 3px}@ .sb-item{padding:0 5px}}',
    // A finger has no hover (as style.css says for the modern skin)
    '@media (hover:none){@ .tb-btn:hover:not(.active){background:linear-gradient(#978874,#776a5c)}@ .win-tab:hover:not(.active){background:var(--wtab);opacity:.85}}',
    // Chinese stays at 11 px or more
    '@:lang(zh) .w-group-title,@:lang(zh) .w-label.soft,@:lang(zh) .w-note,@:lang(zh) .tb-text{font-size:11px}',
  ].join('\n').replace(/@/g, function (m, i, s) { return /media/.test(s.slice(i, i + 6)) ? m : SCOPE; });

  // A's click: a short square blip and a hiss of high noise.
  function click(ac, dest, t, o) {
    var A = G.audio;
    A.tone(ac, dest, t, { freq: 2300, freqEnd: 1300, dur: 0.028, type: 'square', gain: 0.1 * o.gain, attack: 0.001 });
    A.noise(ac, dest, t, { dur: 0.018, gain: 0.3 * o.gain, filter: 'highpass', freq: 3500, attack: 0.001 });
  }

  G.shellSkin.register('classic', {
    label: 'skin.shell.classic',
    css: CSS,
    icons: classicIcons(),
    chart: {
      bg: '#10141a', ink: '#a9b4c2', grid: 'rgba(255,255,255,0.09)', axis: 'rgba(255,255,255,0.35)',
      year: 'rgba(255,255,255,0.22)', muted: 'rgba(169,180,194,0.75)', rule: 'rgba(255,255,255,0.4)', dot: '#10141a',
      tipBg: 'rgba(36,42,52,0.95)', tipInk: '#e8edf2',
      series: ['#ffb43a', '#5ad0c0', '#ff6a5a', '#8ee05a', '#6cb8ff', '#c8a0ff', '#f2e86a', '#ff9ad0'],
    },
    window: { accent: 'title' },
    hud: 'classic',
    logo: logoSVG(),
    font: {
      family: 'Verdana, Tahoma, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "WenQuanYi Micro Hei", sans-serif',
      size: '11px', sizeZh: '12px',
    },
    sounds: { 'ui.click': click },
  });

  G.i18n.add({
    en: { 'skin.shell.classic': 'Classic' },
    zh: { 'skin.shell.classic': '经典' },
  });
})();
