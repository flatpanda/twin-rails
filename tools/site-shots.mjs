// The screenshots of the Pages site (site/img), a --pw script for tools/shot.mjs:
//   OPTS=1 SCN=colossus SEED=11 DAYS=45 CAM="e.x, e.y - 8" \
//     node tools/shot.mjs --size 1200x720 --strict --pw tools/site-shots.mjs
// writes flat.png, classic.png and options.png to OUT (default .tmp/site-shots);
// tools/png-quant.mjs then brings each to 256 colours for the site.
export default async (page, api) => {
  const js = (c) => api.evalJs(c);
  const out = process.env.OUT || '.tmp/site-shots';
  const id = process.env.SCN || 'willowmere', seed = +(process.env.SEED || 11), days = +(process.env.DAYS || 60);
  await js(`G.debug.lang('en'); G.ui.setSkinPreset('modern'); G.scenarios.start('${id}', { seed: ${seed}, quiet: true }); G.ui.title.hide(); G.ui.closeAllWindows(); G.debug.speed(0); 1`);
  await api.frames(4);
  await js(`G.debug.ff(${days} * 75); G.ui.closeAllWindows(); G.debug.speed(1); 1`);
  const r = await js(`(function () { var l = G.parkgen.last.land, e = G.paths.entrances()[0]; G.debug.rot(${+(process.env.ROT || 0)}); G.debug.zoom(${+(process.env.ZOOM || 1)});
    G.debug.cam(${process.env.CAM || '(l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2'}); return [G.state.park.guests, l.x0, l.x1, l.y0, l.y1, e.x, e.y]; })()`);
  console.log('park', JSON.stringify(r));
  await api.frames(40);
  await api.shot(`${out}/flat.png`);
  await js(`G.ui.setSkinPreset('classic'); 1`);
  await api.frames(40);
  await api.shot(`${out}/classic.png`);
  if (process.env.OPTS) {
    await js(`G.ui.setSkinPreset('modern'); G.ui.closeAllWindows(); G.ui.openMenu('options'); G.ui.refresh(); 1`);
    await api.frames(30);
    await api.shot(`${out}/options.png`);
  }
};
