// 55-staff.ui.js -- staff, UI half: the entity provider (G.peepGfx uniforms
// and work poses), click to inspect, the staff window (a tab per type), the
// member window, the pick-up tool, the patrol zone tool and the toolbar button.
(function () {
  'use strict';
  var G = globalThis.G, R = G.render, UI = G.ui, W = G.w, h = UI.h;
  var S = G.staff, PG = G.peepGfx, L = G.peepLook, ST = S.ST, PO = L.POSE;
  var ICON = { handyman: 'broom', mechanic: 'wrench', security: 'shield', entertainer: 'smile' };
  var STATS = {
    handyman: ['swept', 'bins', 'watered', 'fixed', 'mown'], mechanic: ['repairs', 'inspections'],
    security: ['deterred'], entertainer: ['shows', 'cheered'],
  };

  // ------------------------------------------------------------------ sprites
  R.registerEntityProvider('staff', function (view) {
    var st = G.state && G.state.staff, list = st && st.list;
    if (!list || !list.length) return;
    var alpha = G.sim.speed ? G.sim.alpha : 0, t = R.simTime, add = R.groupedAdd(G.skins.resolve('peep', 'add'));
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.s === ST.HELD) continue;
      if (m.n > 0) {
        // pushing the mower over a lawn: the mowing pose, stepping
        var mow = m.job && m.job.k === 'mow';
        add(view, m.look, mow ? PO.MOW : PO.WALK, mow ? PG.walkFrame(m, m.id) & 1 : PG.walkFrame(m, m.id), m.dir, m.x + m.vx * alpha, m.y + m.vy * alpha, m.z, 'staff', m.id);
        continue;
      }
      var pose = S.pose(m);
      add(view, m.look, pose, L.FRAMES[pose] > 1 ? PG.frame(pose, t + m.id * 3, 9) : 0, m.dir, m.x, m.y, m.z, 'staff', m.id);
    }
  }, { category: 'staff' });
  G.pick.register('staff', { click: function (t) { openMember(t.id); } });

  function nameText(m) { return G.tv(S.nameOf(m)); }
  function actText(m) { return G.tv(S.activity(m)); }
  function setText(el, s) { if (el.textContent !== s) el.textContent = s; }
  function locate(m) { var p = S.position(m); UI.goTo(p.x, p.y, p.z); }
  function note(key) { return h('div.w-note', { text: G.t(key) }); }
  function perMonth(cents) { return G.t('staff.perMonth', { amount: G.fmt.money(cents) }); }
  /** Lawns are mown only while fusion flag 'grass' is on (14-grass.js); until then the duty is not shown. */
  function mowShown() { return !!(G.grass && G.grass.on()); }
  /** The costume picker: all S.COSTUMES costumes by name. */
  function costumePicker(get, set) {
    var opts = [];
    for (var c = 0; c < S.COSTUMES; c++) opts.push({ value: c, label: 'staff.costume.' + c });
    return W.dropdown({ options: opts, get: get, set: set, width: 180 });
  }
  /** Dismiss with a confirmation, which warns when his going leaves footpaths in no handyman's zone. */
  function confirmFire(id) {
    var q = S.get(id);
    if (!q) return;
    var n = S.uncoveredIfFired ? S.uncoveredIfFired(id) : 0;
    W.confirm({
      title: 'staff.fire', text: n > 0 ? 'staff.fire.uncovered' : 'staff.fire.text', params: { name: S.nameOf(q), n: n },
      yes: 'staff.fire', danger: true, onYes: function () { UI.toastResult(S.fire({ id: id })); },
    });
  }

  // ------------------------------------------------------------- pick up tool
  function startPickUp(id) {
    var r = UI.toastResult(S.pickUp({ id: id }));
    if (!r.ok) return;
    var done = false;
    function target(p) {
      if (!p || !p.onMap) return null;
      var t = p.pick ? p.pick({ elements: true }) : null;
      if (t && t.type === 'element' && t.el.t === 'path') return { id: id, x: t.x, y: t.y, z: t.el.z };
      return { id: id, x: p.x, y: p.y };
    }
    G.tools.activate({
      id: 'staff.drop', cursor: 'grabbing',
      onHover: function (p) {
        var a = target(p), m = S.get(id);
        if (!a || !m) { G.tools.setTip(null); return; }
        var res = S.drop(a, { test: true });
        G.tools.setTip(res.ok ? G.t('staff.drop.tip', { name: S.nameOf(m) }) : G.tErr(res), res.ok ? 'info' : 'error');
      },
      onDown: function (p) {
        var a = target(p);
        if (!a) return;
        var res = UI.toastResult(S.drop(a));
        if (res.ok) { done = true; G.tools.cancel(); }
      },
      onCancel: function () { if (!done && S.get(id)) S.drop({ id: id }); },
      drawOverlay: function (view, ctx) {
        var p = G.input.pointer(), a = target(p), m = S.get(id);
        if (!a || !m) return;
        var ok = S.drop(a, { test: true }).ok;
        view.markTile(ctx, a.x, a.y, ok ? 'rgba(80,220,140,0.3)' : 'rgba(230,80,60,0.3)', ok ? '#2fbf71' : '#d8433b', 2);
        ctx.save();
        ctx.translate(view.lx(p.wx, p.wy), view.ly(p.wx, p.wy, p.z) - 14);
        G.skins.resolve('peep', 'draw')(ctx, m.look, PO.STAND, 0, 2);
        ctx.restore();
      },
    });
  }

  // ---------------------------------------------------------------- hire tool
  // A new member starts where the player puts him: the Hire button arms this tool, a click on a
  // footpath of the park hires (nobody is hired, and nothing is paid, before that click).
  function startHire(type) {
    var done = false;
    function target(p) {
      if (!p || !p.onMap) return null;
      var t = p.pick ? p.pick({ elements: true }) : null;
      if (t && t.type === 'element' && t.el.t === 'path') return { type: type, x: t.x, y: t.y, z: t.el.z };
      return { type: type, x: p.x, y: p.y };
    }
    G.tools.activate({
      id: 'staff.hire', cursor: 'copy', hireType: type,
      onHover: function (p) {
        var a = target(p);
        if (!a) { G.tools.setTip(null); return; }
        var res = S.hire(a, { test: true });
        G.tools.setTip(res.ok ? G.t('staff.hire.tip', { type: G.t('staff.type.' + type) }) : G.tErr(res), res.ok ? 'info' : 'error');
      },
      onDown: function (p) {
        var a = target(p);
        if (!a) return;
        var res = UI.toastResult(S.hire(a));
        rows.at = -1;
        if (!res.ok) return;
        if (S.get(res.id)) UI.toast('staff.hired', { kind: 'good', params: { name: S.nameOf(S.get(res.id)) } });
        done = true;
        G.tools.cancel();
      },
      onCancel: function () { done = true; },
      drawOverlay: function (view, ctx) {
        var p = G.input.pointer(), a = target(p);
        if (!a || done) return;
        var ok = S.hire(a, { test: true }).ok;
        view.markTile(ctx, a.x, a.y, ok ? 'rgba(80,220,140,0.3)' : 'rgba(230,80,60,0.3)', ok ? '#2fbf71' : '#d8433b', 2);
        ctx.save();
        ctx.translate(view.lx(p.wx, p.wy), view.ly(p.wx, p.wy, p.z) - 14);
        ctx.globalAlpha *= ok ? 1 : 0.6;
        G.skins.resolve('peep', 'draw')(ctx, S.lookFor(type), PO.STAND, 0, 2);
        ctx.restore();
      },
    });
  }
  function hiring(type) { return G.tools.isActive('staff.hire') && G.tools.active.hireType === type; }

  // -------------------------------------------------------- all zones at once
  // The switch of the staff window: every patrol zone on the map, in a colour of its own for each
  // member who has one (ZONE_COLS in the order of the members' ids, round again after ten), with a
  // ring of that colour under the member. The list shows the colour beside the name.
  var ZONE_COLS = ['#4096ff', '#f28a2e', '#2fbf71', '#e0443c', '#b06cf0', '#f6c93a', '#19b8b3', '#ff7ab8', '#8d9aa8', '#a0d911'];
  var allZones = false, zoneCols = { at: -1, by: {} };
  function zoneColor(id) {
    var now = G.platform.now();
    if (now - zoneCols.at > 300 || now < zoneCols.at) {
      var by = {}, k = 0;
      S.list().filter(function (m) { return S.hasZone(m); }).sort(function (a, b) { return a.id - b.id; }).forEach(function (m) { by[m.id] = ZONE_COLS[k++ % ZONE_COLS.length]; });
      zoneCols = { at: now, by: by };
    }
    return zoneCols.by[id] || null;
  }
  function rgba(hex, a) { return 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')'; }
  function drawAllZones(view, ctx) {
    if (!view.main || !allZones) return;
    var list = S.list();
    for (var i = 0; i < list.length; i++) {
      var m = list[i], col = S.hasZone(m) ? zoneColor(m.id) : null;
      if (!col) continue;
      for (var k = 0; k < m.zone.length; k++) {
        var r = S.blockRect(m.zone[k]);
        view.markRect(ctx, r.x0, r.y0, r.x1, r.y1, rgba(col, 0.3), rgba(col, 0.95), 1.5);
      }
      var q = S.position(m);
      if (!S.isHidden(m)) view.markTile(ctx, Math.floor(q.x), Math.floor(q.y), rgba(col, 0.55), '#ffffff', 2);
    }
  }
  function setAllZones(on) {
    allZones = !!on;
    zoneCols.at = -1;
    if (allZones) R.addOverlay('staff.zones', drawAllZones, 35); else R.removeOverlay('staff.zones');
    UI.invalidate();
  }

  // --------------------------------------------------------- patrol zone tool
  var zoneFor = 0;
  function hasBlock(m, b) { return !!m.zone && m.zone.indexOf(b) >= 0; }
  function zoneActive(id) { return zoneFor === id && G.tools.isActive('staff.zone'); }
  function startZone(id) {
    if (!S.get(id)) return;
    var add = true, last = -1;
    function paint(p) {
      if (!p.onMap || !S.get(id)) return;
      var b = S.blockAt(p.x, p.y);
      if (b === last) return;
      last = b;
      S.setZone({ id: id, blocks: [b], on: add });
    }
    G.tools.activate({
      id: 'staff.zone', cursor: 'crosshair',
      onHover: function (p) {
        var m = S.get(id);
        if (!m) { G.tools.cancel(); return; }
        if (!p.onMap) { G.tools.setTip(null); return; }
        G.tools.setTip(G.t(hasBlock(m, S.blockAt(p.x, p.y)) ? 'staff.zone.tipRemove' : 'staff.zone.tipAdd', { name: S.nameOf(m) }), 'info');
      },
      onDown: function (p) {
        var m = S.get(id);
        if (!m || !p.onMap) return;
        add = !hasBlock(m, S.blockAt(p.x, p.y));
        last = -1;
        paint(p);
      },
      onDrag: function (p) { paint(p); },
      onUp: function () { last = -1; },
      onCancel: function () { if (zoneFor === id) zoneFor = 0; },
      drawOverlay: function (view, ctx) {
        var m = S.get(id);
        if (!m) return;
        var z = m.zone || [], i, r;
        // (with all zones in view his is drawn there, in his colour)
        for (i = 0; i < z.length && !allZones; i++) {
          r = S.blockRect(z[i]);
          view.markRect(ctx, r.x0, r.y0, r.x1, r.y1, 'rgba(64,150,255,0.34)', 'rgba(255,255,255,0.28)', 1);
        }
        var p = G.input.pointer();
        if (p && p.onMap) {
          r = S.blockRect(S.blockAt(p.x, p.y));
          view.markRect(ctx, r.x0, r.y0, r.x1, r.y1, 'rgba(255,255,255,0.16)', '#ffffff', 1.5);
        }
        var q = S.position(m);
        if (!S.isHidden(m)) view.markTile(ctx, Math.floor(q.x), Math.floor(q.y), null, '#f6c93a', 3);
      },
    });
    zoneFor = id;
  }

  // ------------------------------------------------------------ member window
  function buildOverview(id) {
    return function (body) {
      var m = S.get(id);
      if (!m) { body.appendChild(note('staff.win.gone')); return; }
      function cur() { return S.get(id); }
      var type = m.type, duties = S.DEFS[type].duties;
      body.appendChild(W.viewport({
        w: 312, h: 140, zoom: 1,
        follow: function () { var q = cur(); if (!q) return null; var p = S.position(q); return { x: p.x, y: p.y, z: p.z + 1 }; },
        onClick: function () { var q = cur(); if (q) locate(q); },
      }));
      body.appendChild(W.row(
        W.textInput({ width: 150, maxLength: 32, get: function () { var q = cur(); return q ? nameText(q) : ''; }, set: function (v) { UI.toastResult(S.rename({ id: id, name: v })); } }),
        W.spacer(),
        W.iconButton({ icon: 'target', tip: 'staff.locate', onClick: function () { var q = cur(); if (q) locate(q); } }),
        W.iconButton({ icon: 'up', tip: 'staff.pickUp', disabled: function () { return !S.pickUp({ id: id }, { test: true }).ok; }, onClick: function () { startPickUp(id); } }),
        W.iconButton({
          icon: 'trash', tip: 'staff.fire',
          onClick: function () { confirmFire(id); },
        })));
      body.appendChild(W.label(function () { var q = cur(); return q ? actText(q) : ''; }));
      if (duties.length) {
        var grp = W.group('staff.duties');
        duties.forEach(function (d, k) {
          if (d === 'mow' && !mowShown()) return;
          grp.appendChild(W.toggle({
            label: 'staff.duty.' + d,
            get: function () { var q = cur(); return !!q && !!(q.duty & (1 << k)); },
            set: function (v) { UI.toastResult(S.setDuty({ id: id, duty: d, on: v })); },
          }));
        });
        body.appendChild(grp);
      }
      if (type === 'entertainer') {
        body.appendChild(W.group('staff.costume', costumePicker(
          function () { var q = cur(); return q ? q.cos : 0; },
          function (v) { UI.toastResult(S.setCostume({ id: id, costume: v })); })));
      }
      body.appendChild(W.group('staff.zone',
        W.row(
          W.toggle({ label: 'staff.zone.edit', tip: 'staff.zone.hint', get: function () { return zoneActive(id); }, set: function (v) { if (v) startZone(id); else G.tools.cancel(); } }),
          W.spacer(),
          W.button({ label: 'staff.zone.clear', small: true, disabled: function () { var q = cur(); return !q || !S.hasZone(q); }, onClick: function () { UI.toastResult(S.setZone({ id: id, clear: true })); } })),
        W.label(function () {
          var q = cur();
          return !q ? '' : S.hasZone(q) ? G.t('staff.zone.size', { n: q.zone.length * S.ZB * S.ZB }) : G.t('staff.zone.none');
        }, 'w-note')));
    };
  }
  function buildStats(id) {
    return function (body) {
      var m = S.get(id);
      if (!m) { body.appendChild(note('staff.win.gone')); return; }
      function val(k) { return function () { var q = S.get(id); return q ? G.fmt.int(q.st[k] | 0) : ''; }; }
      body.appendChild(W.kv('staff.stat.type', function () { return G.t('staff.type.' + m.type); }));
      body.appendChild(W.kv('staff.stat.employed', function () {
        var q = S.get(id);
        return q ? G.t('staff.days', { n: Math.max(0, Math.floor((G.state.clock.tick - q.t0) / G.C.TICKS_PER_DAY)) }) : '';
      }));
      body.appendChild(W.kv('staff.stat.wage', function () { return perMonth(S.wage(m.type)); }));
      body.appendChild(W.kv('staff.stat.paid', function () { var q = S.get(id); return q ? G.fmt.money(Math.round(q.st.paid)) : ''; }));
      var grp = W.group('staff.stat.work');
      STATS[m.type].forEach(function (k) { if (k !== 'mown' || mowShown()) grp.appendChild(W.kv('staff.stat.' + k, val(k))); });
      body.appendChild(grp);
    };
  }
  function openMember(id, tab) {
    var m = S.get(id);
    if (!m) return null;
    var win = UI.openWindow({
      id: 'staff:' + id, icon: ICON[m.type], w: 340,
      title: function () { var q = S.get(id); return q ? nameText(q) : G.t('staff.win.gone'); },
      tabs: [
        { id: 'overview', icon: ICON[m.type], title: 'staff.tab.overview', build: buildOverview(id) },
        { id: 'stats', icon: 'chart', title: 'staff.tab.stats', build: buildStats(id) },
      ],
      update: function (w) { if (!S.get(id)) w.close(); },
      onClose: function () { if (zoneActive(id)) G.tools.cancel(); },
    }, { id: id });
    if (tab && win) win.setTab(tab);
    return win;
  }

  // ------------------------------------------------------------- staff window
  var rows = { at: -1, type: '', list: [] };
  function rowsOf(type) {
    var now = G.platform.now();
    if (rows.type !== type || now - rows.at > 300 || now < rows.at) {
      rows.type = type; rows.at = now;
      rows.list = S.list().filter(function (m) { return m.type === type; });
    }
    return rows.list;
  }
  function buildType(type) {
    return function (body) {
      body.appendChild(W.row(
        W.label(function () { return G.t('staff.win.count', { n: G.fmt.int(S.count(type)), wage: perMonth(S.wage(type)) }); }),
        W.spacer(),
        W.button({
          label: function () { return G.t(hiring(type) ? 'staff.hire.where' : 'staff.hire'); }, icon: 'plus', primary: true, tip: 'staff.hire.hint',
          onClick: function () { if (hiring(type)) G.tools.cancel(); else startHire(type); },
        })));
      // what the job is, and what this park can keep busy, said before anybody is hired
      body.appendChild(W.row(W.label('staff.does.' + type, 'soft staff-does')));
      body.appendChild(W.row(W.label(function () {
        var w = S.workload(type), k = S.WORKLOAD;
        var why = G.t('staff.load.' + type, { guests: G.fmt.int(w.guests), rides: G.fmt.int(w.rides), per: G.fmt.int(type === 'handyman' ? k.HAND_GUESTS : type === 'mechanic' ? k.MECH_RIDES : type === 'security' ? k.GUARD_GUESTS : k.SHOW_GUESTS),
          from: G.fmt.int(type === 'security' ? k.GUARD_FROM : k.SHOW_FROM) });
        var verdict = w.have < w.need ? G.t('staff.load.short', { n: G.fmt.int(w.need) }) : w.have > w.need ? G.t(w.need ? 'staff.load.over' : 'staff.load.none', { n: G.fmt.int(w.need) }) : G.t(w.need ? 'staff.load.enough' : 'staff.load.none', { n: G.fmt.int(w.need) });
        return verdict + ' ' + why;
      }, 'soft staff-load')));
      if (type === 'entertainer') {
        body.appendChild(W.group('staff.costume.new', costumePicker(
          function () { return G.state.staff.costume | 0; },
          function (v) { UI.toastResult(S.setCostume({ costume: v })); })));
      } else {
        var code = S.DEFS[type].code, colors = [PG.staffColor(L.staff(code, 0))].concat(PG.UNIFORM);
        body.appendChild(W.group('staff.uniform', W.swatches({
          colors: colors,
          get: function () { return colors[S.uniform(type)]; },
          set: function (c) { UI.toastResult(S.setUniform({ type: type, color: colors.indexOf(c) })); },
        })));
      }
      body.appendChild(W.list({
        height: 192, rowH: 24, empty: 'staff.list.empty',
        count: function () { return rowsOf(type).length; },
        row: function (i, el) {
          var m = rowsOf(type)[i];
          if (!m) return;
          if (!el._n) {
            el._z = h('span.staff-zone-sw', { style: { display: 'none', width: '10px', height: '10px', borderRadius: '2px', marginRight: '6px', verticalAlign: '-1px', border: '1px solid rgba(30,34,48,0.45)' } });
            el._n = h('b', { style: { marginRight: '8px' } });
            el._a = h('span');
            el.appendChild(el._z); el.appendChild(el._n); el.appendChild(el._a);
          }
          var zc = allZones && S.hasZone(m) ? zoneColor(m.id) : null;
          el._z.style.display = zc ? 'inline-block' : 'none';
          if (zc) el._z.style.background = zc;
          setText(el._n, nameText(m));
          setText(el._a, (S.hasZone(m) && !zc ? '▣ ' : '') + actText(m));
        },
        onClick: function (i) { var m = rowsOf(type)[i]; if (m && S.get(m.id)) { openMember(m.id); locate(m); } },
      }));
      body.appendChild(W.toggle({ label: 'staff.zone.all', tip: 'staff.zone.all.tip', get: function () { return allZones; }, set: setAllZones }));
      body.appendChild(W.kv('staff.win.total', function () { return G.t('staff.win.totalValue', { n: G.fmt.int(S.count()), wage: perMonth(S.monthlyWages()) }); }));
      // wages against what the park took last month: said when they eat more than half of it
      body.appendChild(W.row(W.label(function () {
        var ws = S.wageShare();
        if (!ws.wages || !ws.takings) return '';
        return G.t(ws.share > 1 ? 'staff.wages.over' : ws.share > 0.5 ? 'staff.wages.high' : 'staff.wages.ok', { pct: G.fmt.int(Math.round(ws.share * 100)), takings: G.fmt.money(ws.takings, { whole: true }) });
      }, 'soft staff-wages')));
    };
  }
  var listDef = {
    id: 'staff', title: 'staff.win.title', icon: 'staff', w: 372,
    tabs: S.TYPES.map(function (type) { return { id: type, icon: ICON[type], title: 'staff.tab.' + type, build: buildType(type) }; }),
    // the zones are shown while the window with their switch is open
    onClose: function () { if (allZones) setAllZones(false); if (G.tools.isActive('staff.hire')) G.tools.cancel(); },
  };
  function openList(type) {
    var w = UI.openWindow(listDef);
    if (type && w) w.setTab(type);
    return w;
  }

  S.ui = { open: openMember, openList: openList, pickUp: startPickUp, editZone: startZone, hire: startHire, showZones: setAllZones, zonesShown: function () { return allZones; }, zoneColor: zoneColor };
  G.events.on('gameLoaded', function () { zoneCols.at = -1; });
  G.events.on('action', function () { zoneCols.at = -1; rows.at = -1; });      // a zone painted, somebody hired or dismissed

  /** First candidate key no other shortcut uses yet. */
  function freeKey(cands) {
    var used = {};
    G.keys.list().forEach(function (s) { used[String(s.key).toLowerCase()] = 1; });
    for (var i = 0; i < cands.length; i++) if (!used[cands[i]]) return cands[i];
    return undefined;
  }
  var KEY = freeKey(['h', 'j', 'y']);
  UI.toolbar.add({
    id: 'staff', group: 'manage', order: 40, icon: 'staff', tip: 'staff.win.title', key: KEY,
    onClick: function () { UI.toggleWindow(listDef); },
    active: function () { return !!UI.getWindow('staff'); },
  });
  if (KEY) G.keys.register({ id: 'staff', key: KEY, label: 'staff.win.title', fn: function () { UI.toggleWindow(listDef); } });

  G.i18n.add({
    en: {
      'staff.win.title': 'Staff', 'staff.win.gone': 'This staff member no longer works here',
      'staff.tab.handyman': 'Handymen', 'staff.tab.mechanic': 'Mechanics', 'staff.tab.security': 'Security guards',
      'staff.tab.entertainer': 'Entertainers', 'staff.tab.overview': 'Overview', 'staff.tab.stats': 'Record',
      'staff.win.count': '{n} employed · {wage} each', 'staff.perMonth': '{amount} a month',
      'staff.win.total': 'Whole crew', 'staff.win.totalValue': '{n} staff · {wage}',
      'staff.does.handyman': 'Sweeps the paths, empties the bins, waters the flower beds and mends smashed benches, bins and lamps.',
      'staff.does.mechanic': 'Repairs rides that break down and inspects them, which keeps them reliable.',
      'staff.does.security': 'Walks where unhappy guests gather and keeps them from smashing benches, bins and lamps.',
      'staff.does.entertainer': 'Performs at the longest queue lines and in crowds: guests who watch are happier and wait longer in line. In a busy park with long queues an entertainer about earns the wage.',
      'staff.load.short': 'This park could use {n}.', 'staff.load.enough': 'Enough for this park.', 'staff.load.over': 'More than this park needs: {n} would do.',
      'staff.load.none': 'This park does not need one yet.',
      'staff.load.handyman': '{guests} guests: one handyman keeps up with about {per}.',
      'staff.load.mechanic': '{rides} {rides:ride|rides}: one mechanic looks after about {per}.',
      'staff.load.security': '{guests} guests: vandals get bold from about {from}, then one guard for every {per}.',
      'staff.load.entertainer': '{guests} guests: worth it from about {from}, then one for every {per}.',
      'staff.wages.ok': 'Wages are {pct} % of last month\u2019s takings of {takings}.',
      'staff.wages.high': 'Wages eat {pct} % of last month\u2019s takings of {takings}.',
      'staff.wages.over': 'Wages are {pct} % of last month\u2019s takings of {takings}: the crew costs more than the park earns.',
      'staff.hire': 'Hire', 'staff.hired': '{name} has started work', 'staff.list.empty': 'Nobody hired yet',
      'staff.hire.where': 'Click a footpath…', 'staff.hire.hint': 'Hire one more: then click the footpath where he is to start',
      'staff.hire.tip': 'New hire ({type}): starts here',
      'staff.zone.all': 'Show all patrol zones', 'staff.zone.all.tip': 'Every patrol zone on the map, in a colour of its own for each member of staff. The list shows the colours.',
      'staff.uniform': 'Uniform colour', 'staff.costume': 'Costume', 'staff.costume.new': 'Costume of new hires',
      'staff.costume.0': 'Bear', 'staff.costume.1': 'Clown', 'staff.costume.2': 'Long-eared rabbit',
      'staff.costume.3': 'Panda cub', 'staff.costume.4': 'Striped tiger', 'staff.costume.5': 'Tin knight',
      'staff.costume.6': 'Clockwork robot', 'staff.costume.7': 'Little dinosaur', 'staff.costume.8': 'Moon walker',
      'staff.locate': 'Show on the map', 'staff.pickUp': 'Pick up and move', 'staff.fire': 'Dismiss',
      'staff.fire.text': 'Dismiss {name}?', 'staff.drop.tip': 'Put {name} down here',
      'staff.fire.uncovered': 'Dismiss {name}? Then {n} {n:path tile is|path tiles are} in no handyman\u2019s patrol zone, and nobody sweeps {n:it|them}.',
      'staff.duties': 'Duties', 'staff.zone': 'Patrol zone', 'staff.zone.edit': 'Paint the zone on the map',
      'staff.zone.hint': 'Click or drag on the map: blocks of 4 x 4 tiles are added, or removed where the zone already is',
      'staff.zone.clear': 'Clear', 'staff.zone.none': 'No zone: works all over the park', 'staff.zone.size': 'Stays inside {n} tiles',
      'staff.zone.tipAdd': 'Add to the zone of {name}', 'staff.zone.tipRemove': 'Take out of the zone of {name}',
      'staff.days': '{n} {n:day|days}', 'staff.stat.type': 'Job', 'staff.stat.employed': 'Employed for', 'staff.stat.wage': 'Wage',
      'staff.stat.paid': 'Paid so far', 'staff.stat.work': 'Work done',
      'staff.stat.swept': 'Path tiles swept', 'staff.stat.bins': 'Bins emptied', 'staff.stat.watered': 'Gardens watered',
      'staff.stat.fixed': 'Furniture repaired', 'staff.stat.repairs': 'Rides fixed', 'staff.stat.inspections': 'Rides inspected',
      'staff.stat.mown': 'Lawn tiles mown',
      'staff.stat.deterred': 'Vandals deterred', 'staff.stat.shows': 'Performances', 'staff.stat.cheered': 'Guests cheered up',
    },
    zh: {
      'staff.win.title': '员工', 'staff.win.gone': '这名员工已不在此工作',
      'staff.tab.handyman': '清洁工', 'staff.tab.mechanic': '机械师', 'staff.tab.security': '保安',
      'staff.tab.entertainer': '演员', 'staff.tab.overview': '概览', 'staff.tab.stats': '工作记录',
      'staff.win.count': '在职 {n} 人 · 每人{wage}', 'staff.perMonth': '每月 {amount}',
      'staff.win.total': '全体员工', 'staff.win.totalValue': '{n} 人 · {wage}',
      'staff.does.handyman': '清扫步道、清空垃圾桶、给花坛浇水，并修好被砸坏的长椅、垃圾桶和路灯。',
      'staff.does.mechanic': '修理出故障的设施，并定期检查，让设施更可靠。',
      'staff.does.security': '在不满的游客聚集处巡视，防止他们砸坏长椅、垃圾桶和路灯。',
      'staff.does.entertainer': '在最长的排队道旁和人多的地方表演：看表演的游客更快乐，也更有耐心排队。在排着长队的热闹乐园里，一名演员大致能挣回自己的工资。',
      'staff.load.short': '这座乐园需要 {n} 人。', 'staff.load.enough': '人手正好。', 'staff.load.over': '人手过多：{n} 人就够了。',
      'staff.load.none': '这座乐园暂时还用不着。',
      'staff.load.handyman': '现有游客 {guests} 人：一名清洁工大约照应 {per} 人。',
      'staff.load.mechanic': '现有设施 {rides} 座：一名机械师大约照看 {per} 座。',
      'staff.load.security': '现有游客 {guests} 人：约 {from} 人起破坏行为增多，此后每 {per} 人配一名保安。',
      'staff.load.entertainer': '现有游客 {guests} 人：约 {from} 人起值得雇用，此后每 {per} 人配一名。',
      'staff.wages.ok': '工资占上月营业收入 {takings} 的 {pct}%。',
      'staff.wages.high': '工资吃掉了上月营业收入 {takings} 的 {pct}%。',
      'staff.wages.over': '工资相当于上月营业收入 {takings} 的 {pct}%：员工开支已超过乐园收入。',
      'staff.hire': '雇用', 'staff.hired': '{name}已上岗', 'staff.list.empty': '还没有雇用任何人',
      'staff.hire.where': '点击一格步道…', 'staff.hire.hint': '再雇用一人：随后点击他上岗的那格步道',
      'staff.hire.tip': '新雇的{type}从这里上岗',
      'staff.zone.all': '显示所有巡逻区域', 'staff.zone.all.tip': '在地图上同时显示所有巡逻区域，每名员工一种颜色，列表里标有对应的颜色。',
      'staff.uniform': '制服颜色', 'staff.costume': '表演服装', 'staff.costume.new': '新演员的服装',
      'staff.costume.0': '小熊', 'staff.costume.1': '小丑', 'staff.costume.2': '长耳兔',
      'staff.costume.3': '熊猫宝宝', 'staff.costume.4': '条纹虎', 'staff.costume.5': '铁皮骑士',
      'staff.costume.6': '发条机器人', 'staff.costume.7': '小恐龙', 'staff.costume.8': '月球漫步者',
      'staff.locate': '在地图上显示', 'staff.pickUp': '提起并移动', 'staff.fire': '解雇',
      'staff.fire.text': '确定解雇{name}吗？', 'staff.drop.tip': '把{name}放在这里',
      'staff.fire.uncovered': '确定解雇{name}吗？这样会有 {n} 格步道不在任何清洁工的巡逻区域内，没人清扫。',
      'staff.duties': '职责', 'staff.zone': '巡逻区域', 'staff.zone.edit': '在地图上划定区域',
      'staff.zone.hint': '在地图上点击或拖动：以 4 x 4 格为一块加入区域，点在已有区域上则移除',
      'staff.zone.clear': '清除', 'staff.zone.none': '未划定区域：在整个乐园工作', 'staff.zone.size': '只在 {n} 格范围内活动',
      'staff.zone.tipAdd': '加入{name}的巡逻区域', 'staff.zone.tipRemove': '从{name}的巡逻区域移除',
      'staff.days': '{n} 天', 'staff.stat.type': '工种', 'staff.stat.employed': '已工作', 'staff.stat.wage': '工资',
      'staff.stat.paid': '累计已付', 'staff.stat.work': '工作成果',
      'staff.stat.swept': '清扫步道格数', 'staff.stat.bins': '清空垃圾桶次数', 'staff.stat.watered': '浇灌花坛次数',
      'staff.stat.fixed': '修好的步道物件', 'staff.stat.repairs': '修好的设施', 'staff.stat.inspections': '检查过的设施',
      'staff.stat.mown': '修剪草坪格数',
      'staff.stat.deterred': '制止的破坏行为', 'staff.stat.shows': '表演场次', 'staff.stat.cheered': '逗乐的游客',
    },
  });
})();
