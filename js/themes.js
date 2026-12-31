// name, page, card, field, field when done, muted text, accent, text on accent, text
const T = (name, ...c) => ({ name, light: c[0] > 'e', vars: Object.fromEntries('gcidmakt'.split('').map((k, i) => ['--' + k, '#' + c[i]])) });
export const THEMES = {
  wine: T('יין וורוד', '1f0813', '3a1225', '561d38', '74304f', 'd9a9ba', 'ff8fa3', '33060f', 'fff0f3'),
  plum: T('שזיף ואלמוג', '170a1c', '2c1735', '43264e', '5b3768', 'c3a9c9', 'ff7d6b', '2a0b08', 'fbeef2'),
  indigo: T('אינדיגו ואפרסק', '110d28', '231c49', '372d6b', '4a3e88', 'b5add9', 'ffab85', '331505', 'f4f0ff'),
  night: T('לילה ותכלת', '07162b', '102844', '1b3d62', '28527e', 'a3bddb', '6fd0ff', '04233a', 'eef7ff'),
  forest: T('יער ומנטה', '08190f', '12301f', '1d4a31', '2a6242', 'a4ccb4', '7fe3ae', '04281a', 'effaf3'),
  coal: T('פחם ולבן', '131314', '242426', '39393d', '515157', 'b4b4ba', 'f5f5f7', '131314', 'fafafa'),
  choco: T('שוקולד וקרמל', '1c100a', '351f14', '503122', '6a4330', 'd3b39f', 'f0ad75', '321804', 'fff4ea'),
  teal: T('טורקיז וצהוב', '04201f', '0b3836', '155250', '216c69', '9fcfcb', 'ffd84d', '2c2300', 'effdfb'),
  violet: T('סגול ולילך', '160b2e', '2b1950', '412a72', '573c92', 'bfade0', 'c9a5ff', '220a4a', 'f6f0ff'),
  red: T('שחור ואדום', '0b0b0c', '1f1c1d', '382c2e', '5a2f35', 'bdaeb0', 'ff6464', '2b0204', 'fdf3f3'),
  blush: T('ורוד בהיר', 'fff3f1', 'ffffff', 'fbe0df', 'f6c5c8', '7d4a55', 'b52a4d', 'ffffff', '3a0d1c'),
  sky: T('לבן וכחול', 'eef3fb', 'ffffff', 'dce7f8', 'b9d0f3', '4c5f7d', '1f56c4', 'ffffff', '0e1d38'),
};
export function applyTheme(id) {
  const t = THEMES[id] || THEMES.wine, r = document.documentElement;
  for (const [k, v] of Object.entries(t.vars)) r.style.setProperty(k, v);
  r.style.colorScheme = t.light ? 'light' : 'dark'; r.classList.toggle('light', t.light);
  document.querySelector('meta[name=theme-color]').content = t.light ? t.vars['--a'] : t.vars['--g'];
  try { localStorage.setItem('gym.theme', id); } catch {}
}
