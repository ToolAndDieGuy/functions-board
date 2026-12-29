/* ---------- drawing (0.10.0): a view's HTML put on the page by updating what's there ----------
   morph(target, html) makes target's children what html says, as innerHTML would, but keeps the elements that are
   still there: matched by what they are (tag and data-key, data-id, data-label, data-fn, data-act, data-tid, data-e,
   data-i), else by tag in order. So the element with focus keeps it, a scrolled list keeps its place, and a
   listener someone put on an element stays. Attributes are made the same; a form field gets the value its HTML
   gives it (as innerHTML would), unless it has focus (what's being typed stays). Elements of the SVG namespace
   aren't drawn with it: an <svg>'s content is put whole. */
export const MORPH_IDS = ['data-key', 'data-id', 'data-label', 'data-fn', 'data-act', 'data-tid', 'data-e', 'data-i'];
export function morphId(n) {
  if (n.nodeType !== 1) return '#' + n.nodeType;
  const ids = MORPH_IDS.map((a) => n.getAttribute(a)).filter((v) => v != null);
  return n.tagName + (ids.length ? '|' + MORPH_IDS.map((a) => n.getAttribute(a) || '').join('|') : '');
}
// (0.37.0rc3) the element with focus keeps a tabindex its new HTML doesn't give it: a heading the board put the focus
// on (the drawer's title, made focusable for that) would stop being focusable when drawn again, and the focus would
// go nowhere
export function morphAttrs(old, nu, focused) {
  for (const a of [...old.attributes]) if (!nu.hasAttribute(a.name) && !(old.tagName === 'DETAILS' && a.name === 'open') && !(old === focused && a.name === 'tabindex')) old.removeAttribute(a.name);
  for (const a of [...nu.attributes]) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
}
export function morphField(old, focused) {
  if (old === focused) return;
  const t = old.tagName;
  if (t === 'INPUT') {
    if (old.type === 'checkbox' || old.type === 'radio') old.checked = old.hasAttribute('checked');
    else if (old.type !== 'file') old.value = old.getAttribute('value') || '';
  } else if (t === 'TEXTAREA') old.value = old.textContent;
  else if (t === 'SELECT') {
    const opts = [...old.options], pick = opts.find((o) => o.hasAttribute('selected'));
    old.selectedIndex = pick ? opts.indexOf(pick) : opts.length && !old.multiple ? 0 : -1;
  }
}
export function morphChildren(old, nu, focused) {
  const olds = [...old.childNodes], used = new Set(), byId = new Map();
  olds.forEach((o) => { const k = morphId(o); if (!byId.has(k)) byId.set(k, []); byId.get(k).push(o); });
  let at = 0;
  const take = (o) => { used.add(o); const l = byId.get(morphId(o)); l.splice(l.indexOf(o), 1); return o; };
  [...nu.childNodes].forEach((n, i) => {
    const k = morphId(n);
    let o = null;
    if (n.nodeType === 1 && k.includes('|')) o = (byId.get(k) || [])[0] || null;
    else { while (at < olds.length && used.has(olds[at])) at++; for (let j = at; j < olds.length; j++) if (!used.has(olds[j]) && morphId(olds[j]) === k) { o = olds[j]; break; } }
    let el;
    if (o) {
      take(o);
      el = o;
      if (n.nodeType === 1) {
        morphAttrs(o, n, focused);
        // an <svg>'s content, and an element of another namespace, put whole
        if (o.namespaceURI !== n.namespaceURI || /\/svg$/.test(o.namespaceURI || '')) { if (o.innerHTML !== n.innerHTML) o.innerHTML = n.innerHTML; }
        // (0.37.1b5) and Home Assistant's form (a setup-flow helper's settings in Edit), which was made again on every draw
        else if (o.classList.contains('selbox') && o.firstElementChild && (o.firstElementChild.tagName === 'HA-SELECTOR' || o.firstElementChild.tagName === 'HA-FORM')) { /* keep mounted HA selector across redraws */ }
        else morphChildren(o, n, focused);
        morphField(o, focused);
      } else if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
    } else el = old.ownerDocument.importNode(n, true);
    const here = old.childNodes[i];
    if (here !== el) old.insertBefore(el, here || null);
  });
  while (old.childNodes.length > nu.childNodes.length) old.removeChild(old.lastChild);
}
export function morph(target, html) {
  const doc = target.ownerDocument, tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const root = target.getRootNode(), focused = (root && root.activeElement) || doc.activeElement;
  morphChildren(target, tpl.content, focused);
  // an element moved to its new place loses focus on the way: give it back
  if (focused && focused !== doc.body && target.contains(focused) && root.activeElement !== focused) focused.focus({ preventScroll: true });
}

// scrolled to in the list it is in, a third of the way down, when it isn't all in sight there. (Nothing around that list moves:
// the browser's own way scrolls the board under a panel too)
export function inSight(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(p).overflowY) || p.scrollHeight <= p.clientHeight + 1) continue;
    const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(), third = Math.max(0, (b.height - a.height) / 3);
    if (a.top < b.top + Math.min(third, 56) || a.bottom > b.bottom - Math.min(third, 24)) p.scrollTop += a.top - b.top - third;
    return;
  }
}
// ... and kept so as what is drawn there goes on growing (Home Assistant's editors take seconds over it), until the person does something.
// (after 0.39.0b14) That is told by what they do, never by where the list stands or by how long it has been: a list moves by itself as what is above
// changes, and an editor that came after three seconds was left under the fold. acts: where their doings are heard; → what ends it
const ACTS = ['pointerdown', 'wheel', 'touchmove', 'keydown'];
export function keepInSight(el, body, acts) {
  const grows = new ResizeObserver(() => { if (el.isConnected) inSight(el); else stop(); });
  const stop = () => { grows.disconnect(); ACTS.forEach((k) => acts.removeEventListener(k, stop)); };
  ACTS.forEach((k) => acts.addEventListener(k, stop, { passive: true }));
  [el, ...body.children].forEach((x) => grows.observe(x));
  inSight(el);
  return stop;
}
