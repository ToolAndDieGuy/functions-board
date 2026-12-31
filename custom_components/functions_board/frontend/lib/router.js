// The board's addresses (0.37.0). Under the panel's prefix (/functions):
//   ''                      Home
//   /<label>                a function (as since 0.9: old links and bookmarks keep working)
//   /-/<page>[/<part>...]   a page: Map, Home health, Labels, Snapshots, Replace, Sort into functions, Template Studio,
//                           with its sub-views as further parts (/-/labels/<label>/merge)
// The first segment '-' is reserved for pages. No label can have that id: Home Assistant makes a label's id from its
// name with its slugifier (letters, digits and '_'; 'unknown' when nothing is left), so a function never collides
// with a page.
//
// parseRoute(path) -> { kind: 'home' } | { kind: 'fn', label } | { kind: 'page', page, parts: [...] }
//                   | { kind: 'lost', what } (an address that names no page of the board's)
// routePath(route) -> the path for it, the other way ('' for Home). Both are pure: the board does the navigating.
export const PAGE_MARK = '-';
export const PAGES = ['map', 'health', 'labels', 'snapshots', 'replace', 'sort', 'studio', 'blueprints'];

const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };

export function parseRoute(path) {
  const segs = String(path == null ? '' : path).split(/[?#]/)[0].split('/').filter(Boolean).map(dec);
  if (!segs.length) return { kind: 'home' };
  if (segs[0] !== PAGE_MARK) return { kind: 'fn', label: segs[0] };
  if (segs.length < 2) return { kind: 'home' };
  if (!PAGES.includes(segs[1])) return { kind: 'lost', what: segs[1] };
  return { kind: 'page', page: segs[1], parts: segs.slice(2) };
}

export function routePath(route) {
  const r = route || { kind: 'home' };
  if (r.kind === 'fn' && r.label) return '/' + encodeURIComponent(r.label);
  if (r.kind === 'page' && PAGES.includes(r.page)) return '/' + [PAGE_MARK, r.page].concat(r.parts || []).map((s) => encodeURIComponent(String(s))).join('/');
  return '';
}

// two routes to the same place (parts in order). (0.37.3, N37) an address that names nothing is no place: it isn't
// Home, though both are written ''
export const sameRoute = (a, b) => !(a && a.kind === 'lost') && !(b && b.kind === 'lost') && routePath(a) === routePath(b);
