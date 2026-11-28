'use strict';
// A small YAML reader for the fake Home Assistant's functions_board/parse_package (tests only: the real one is
// PyYAML's safe loader, and tests/e2e/contract.test.js compares the two on the same packages). It reads block
// mappings and lists, flow [] and {}, plain, 'single' and "double" quoted scalars, | and > blocks, and comments; it
// refuses !tags as the safe loader does, and anything it doesn't know, with the line, as a parse error.

class YamlError extends Error {
  constructor(why, line, detail) { super(detail || why); this.why = why; this.line = line; this.detail = detail || ''; }
}

// a plain scalar typed as PyYAML's resolver types it (YAML 1.1: yes/no/on/off, octal 017, base 60 7:30, dates)
const BOOL = /^(?:yes|Yes|YES|no|No|NO|true|True|TRUE|false|False|FALSE|on|On|ON|off|Off|OFF)$/;
const NUL = /^(?:~|null|Null|NULL)$/;
const INT = /^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?(?:0|[1-9][0-9_]*)|[-+]?0x[0-9a-fA-F_]+|[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+)$/;
const FLOAT = /^(?:[-+]?(?:[0-9][0-9_]*)\.[0-9_]*(?:[eE][-+][0-9]+)?|\.[0-9_]+(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const DATE = /^\d{4}-\d\d?-\d\d?$/;
const sixty = (t) => { const sign = t[0] === '-' ? -1 : 1, parts = t.replace(/^[-+]/, '').split(':'); return sign * parts.reduce((a, p) => a * 60 + parseFloat(p), 0); };
function scalar(s, line) {
  const t = s.trim();
  if (t === '' || NUL.test(t)) return null;
  if (/^!/.test(t)) throw new YamlError('tag', line, t.split(/\s/)[0]);
  if (t[0] === '"') { try { return JSON.parse(t); } catch (e) { throw new YamlError('yaml', line, 'found unexpected end of stream'); } }
  if (t[0] === "'") { if (!/'$/.test(t) || t.length < 2) throw new YamlError('yaml', line, 'found unexpected end of stream'); return t.slice(1, -1).replace(/''/g, "'"); }
  if (t === '[]') return [];
  if (t === '{}') return {};
  if (t[0] === '[' || t[0] === '{') return flow(t, line);
  if (BOOL.test(t)) return /^(?:yes|true|on)$/i.test(t);
  if (INT.test(t)) {
    const u = t.replace(/_/g, ''), sign = u[0] === '-' ? -1 : 1, b = u.replace(/^[-+]/, '');
    if (b.includes(':')) return sixty(u);
    if (/^0b/.test(b)) return sign * parseInt(b.slice(2), 2);
    if (/^0x/.test(b)) return sign * parseInt(b.slice(2), 16);
    if (/^0[0-7]+$/.test(b)) return sign * parseInt(b, 8);
    return sign * parseInt(b, 10);
  }
  if (FLOAT.test(t)) {
    const u = t.replace(/_/g, '');
    if (/inf$/i.test(u)) return u[0] === '-' ? -Infinity : Infinity;
    if (/nan$/i.test(u)) return NaN;
    return u.includes(':') ? sixty(u) : parseFloat(u);
  }
  if (DATE.test(t)) { const [y, m, d] = t.split('-').map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  return t;
}
function flow(t, line) {
  let i = 0;
  const ws = () => { while (/\s/.test(t[i] || '')) i++; };
  const item = () => {
    ws();
    if (t[i] === '[') { i++; const out = []; ws(); if (t[i] === ']') { i++; return out; } for (;;) { out.push(item()); ws(); if (t[i] === ',') { i++; continue; } if (t[i] === ']') { i++; return out; } throw new YamlError('yaml', line, "expected ',' or ']'"); } }
    if (t[i] === '{') { i++; const out = {}; ws(); if (t[i] === '}') { i++; return out; } for (;;) { const k = item(); ws(); if (t[i] !== ':') throw new YamlError('yaml', line, "expected ':'"); i++; out[String(k)] = item(); ws(); if (t[i] === ',') { i++; continue; } if (t[i] === '}') { i++; return out; } throw new YamlError('yaml', line, "expected ',' or '}'"); } }
    if (t[i] === '"') { let j = i + 1; while (j < t.length && t[j] !== '"') { if (t[j] === '\\') j++; j++; } const v = JSON.parse(t.slice(i, j + 1)); i = j + 1; return v; }
    // a plain scalar in a flow ends at , ] } or a ": " (a colon followed by a space, or at the end)
    let j = i; while (j < t.length && !/[,\]}]/.test(t[j]) && !(t[j] === ':' && /[\s,\]}]|^$/.test(t[j + 1] || ''))) j++;
    const v = scalar(t.slice(i, j), line); i = j; return v;
  };
  const v = item(); ws();
  if (i !== t.length) throw new YamlError('yaml', line, 'unexpected characters after a flow collection');
  return v;
}

// one line's text without its comment (a # after a space, outside quotes)
function uncomment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && (q === "'" || s[i - 1] !== '\\')) q = null; continue; }
    if (c === '"' || c === "'") { if (i === 0 || /[\s:[{,-]/.test(s[i - 1])) q = c; continue; }
    if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).replace(/\s+$/, '');
  }
  if (q) return s;
  return s.replace(/\s+$/, '');
}

function parse(text) {
  const raw = String(text).replace(/\r\n?/g, '\n').split('\n');
  const lines = raw.map((l, n) => ({ n: n + 1, ind: l.match(/^ */)[0].length, text: l }));
  if (lines.some((l) => /^\t/.test(l.text.slice(l.ind)))) throw new YamlError('yaml', lines.find((l) => /^\t/.test(l.text.slice(l.ind))).n, 'found character \'\\t\' that cannot start any token');
  let i = 0;
  const skip = () => { while (i < lines.length && (/^\s*(#.*)?$/.test(lines[i].text) || /^(---|\.\.\.)\s*$/.test(lines[i].text))) i++; };
  // a | or > block's text, its lines indented under the key
  const block = (style, at) => {
    const out = [];
    let ind = null;
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*$/.test(l.text)) { out.push(''); i++; continue; }
      if (ind === null) ind = l.ind;
      if (l.ind < ind || l.ind <= at) break;
      out.push(l.text.slice(ind)); i++;
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    const keep = style.includes('-') ? '' : '\n';
    return (style[0] === '>' ? out.join(' ').replace(/ ?\n ?/g, '\n') : out.join('\n')) + keep;
  };
  const depth = (t) => { let d = 0, q = null; for (const c of t) { if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '[' || c === '{') d++; else if (c === ']' || c === '}') d--; } return d; };
  const value = (rest, at, line) => {
    let r = uncomment(rest).trim();
    if (/^[|>][-+]?$/.test(r)) { i++; return block(r, at); }
    // a flow that goes on over the next lines, as YAML allows: read on until it closes (an error names the last line)
    if (/^[[{]/.test(r) && depth(r) > 0) {
      let last = line;
      while (depth(r) > 0 && i + 1 < lines.length) { i++; if (lines[i].text.trim()) last = lines[i].n; r += ' ' + uncomment(lines[i].text).trim(); }
      i++;
      try { return scalar(r, last); } catch (e) { if (e instanceof YamlError) e.line = last; throw e; }
    }
    i++;
    if (r === '') { skip(); if (i < lines.length && (lines[i].ind > at || (lines[i].ind === at && /^- |^-$/.test(lines[i].text.slice(at))))) return node(lines[i].ind); return null; }
    return scalar(r, line);
  };
  function node(ind) {
    skip();
    if (i >= lines.length) return null;
    const first = lines[i].text.slice(ind);
    if (/^-( |$)/.test(first)) {
      const out = [];
      while (i < lines.length) {
        skip();
        if (i >= lines.length) break;
        const l = lines[i];
        if (l.ind < ind) break;
        if (l.ind > ind) throw new YamlError('yaml', l.n, 'bad indentation of a sequence entry');
        const t = l.text.slice(ind);
        if (!/^-( |$)/.test(t)) break;
        const rest = t.slice(2);
        if (!rest.trim()) { i++; out.push(node(lines[i] ? lines[i].ind : ind + 2)); continue; }
        // "- key: value": a mapping starting on the dash's line
        const sub = ind + 2 + (rest.length - rest.replace(/^ +/, '').length);
        // ("- - x": a list starting on the dash's line, the same way)
        if (/^-( |$)/.test(rest.trimStart()) || (/^(?:"[^"]*"|'[^']*'|[^\s:'"[{#][^:]*?):(?: |$)/.test(rest.trimStart()) && !/^[[{]/.test(rest.trimStart()))) {
          lines[i] = { n: l.n, ind: sub, text: ' '.repeat(sub) + rest.trimStart() };
          out.push(node(sub));
        } else out.push(value(rest, ind, l.n));
      }
      return out;
    }
    const out = {};
    while (i < lines.length) {
      skip();
      if (i >= lines.length) break;
      const l = lines[i];
      if (l.ind < ind) break;
      if (l.ind > ind) throw new YamlError('yaml', l.n, 'mapping values are not allowed here');
      const t = l.text.slice(ind);
      if (/^-( |$)/.test(t)) break;
      const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s'"#][^:]*?):(?: (.*)|$)/.exec(t);
      if (!m) throw new YamlError('yaml', l.n, "could not find expected ':'");
      const k = scalar(m[1], l.n);
      out[String(k)] = value(m[2] || '', ind, l.n);
    }
    return out;
  }
  skip();
  if (i >= lines.length) return null;
  const v = node(lines[i].ind);
  skip();
  if (i < lines.length) throw new YamlError('yaml', lines[i].n, 'expected <block end>, but found another node');
  return v;
}

// functions_board/parse_package's answer: { data } or { refused: { why, line, detail } } (packages.py)
function parsePackage(text) {
  if (Buffer.byteLength(String(text), 'utf8') > 512000) return { refused: { why: 'too_large', line: null, detail: '' } };
  try { return { data: parse(text) }; } catch (e) {
    if (e instanceof YamlError) return { refused: { why: e.why, line: e.line || null, detail: e.why === 'tag' ? e.detail : e.detail } };
    throw e;
  }
}

module.exports = { parse, parsePackage, YamlError };
