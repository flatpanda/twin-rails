// 22-park.js -- minimal park record (G.park): name, open flag and the
// headline numbers shown in the status bar. The park/guest modules own the
// real rules and simply keep these fields up to date.
// SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  // state.park = {
  //   name: string | null   the name the player gave; null = not renamed
  //   nameKey: string | null  i18n key of the name the scenario gave the park:
  //                         shown (in the current language) until the player
  //                         renames it. Saves made before this field keep the
  //                         name they stored. Neither set: the default name.
  //   open: bool
  //   rating: 0..999        written by the park-rating module
  //   guests: int           guests currently in the park (written by guests module)
  //   entryFee: cents
  // }
  // What an empty park is worth to a visitor is about $2.40 (G.park.entranceValue), so a new
  // park asks $2; the fee is the player's to raise as the park grows.
  var DEFAULT_FEE = 200;
  G.park = {
    /** The park's name as shown: the player's, else the scenario's in the current language, else the default. */
    name: function () { return G.park.givenName() || G.t('park.defaultName'); },
    /**
     * The name without the default: the player's, else the scenario's in the
     * current language, else ''. For a name field and for save slot labels.
     */
    givenName: function () {
      var p = G.state.park;
      return p.name || (p.nameKey && G.i18n.has(p.nameKey) ? G.t(p.nameKey) : '');
    },
    /**
     * Rename the park. An empty name, or the name it shows anyway, leaves it
     * following the scenario's name (and the language).
     */
    setName: function (name) {
      name = name ? String(name).trim().slice(0, 40) : '';
      var p = G.state.park, was = p.name;
      if (!name) p.name = null;
      else if (p.name || name !== G.park.givenName()) p.name = name;
      if (p.name !== was) G.events.emit('parkChanged');
    },
    isOpen: function () { return !!G.state.park.open; },
    setOpen: function (open) {
      G.state.park.open = !!open;
      G.events.emit('parkChanged');
    },
    rating: function () { return G.state.park.rating; },
    guests: function () { return G.state.park.guests; },
  };

  G.registerModule({
    name: 'park',
    init: function (state, scenario) {
      state.park = {
        name: scenario && scenario.parkName ? String(scenario.parkName).slice(0, 40) : null,
        nameKey: scenario && typeof scenario.parkNameKey === 'string' ? scenario.parkNameKey : null,
        open: true,
        rating: 0,
        guests: 0,
        entryFee: scenario && scenario.entryFee !== undefined ? scenario.entryFee : DEFAULT_FEE,
      };
    },
    load: function (state) {
      if (!state.park) this.init(state, null);
      if (state.park.nameKey === undefined) state.park.nameKey = null;     // saves from before the field: the stored name stands
    },
  });

  G.i18n.add({
    en: { 'park.defaultName': 'Unnamed Park' },
    zh: { 'park.defaultName': '未命名乐园' },
  });
})();
