// The window matrix of tools/ui-matrix.mjs on one skin pair only (default
// the classic art in the classic shell): every window, tab and inner tab
// strip in English and Chinese at three page sizes, with the same
// assertions. A --pw script for tools/shot.mjs:
//   UIM_OUT=.tmp/shots/cm node tools/shot.mjs --strict --pw tools/classic-matrix.mjs
//   CM_SKIN=modern CM_ART=classic ... (another pair)
// (Not named ui-*.mjs: tools/check.mjs runs the whole matrix, every pair, once.)
import matrix from './ui-matrix.mjs';

export default async (page, api) => {
  process.env.UIM_SKINS = (process.env.CM_ART || 'classic') + '/' + (process.env.CM_SKIN || 'classic');
  await matrix(page, api);
  console.log('[classic-matrix] ok  the matrix ran on ' + process.env.UIM_SKINS);
};
