// The sandbox: templates, made to read the sandbox's states when Home Assistant renders them.
/* ---------- Sandbox templates: rendered by Home Assistant, reading the sandbox's states ----------
   The template's state functions are renamed to stand-ins that read fb_s (the sandbox's states) first and the
   real ones for everything else; the clock functions read fb_t (the sandbox clock). What still reads Home
   Assistant directly is reported, so a result built partly on the real house is never passed off as the sandbox's. */
// the ends of a template rendered as text (_sbxTpl's opt.raw)
export const SBX_RAW = '\u27eafb\u27eb';
export const SBX_PRELUDE = [
  // (0.39.0b13) a state as Home Assistant shows it: a sensor's number to the places its settings give it (dp), and its unit after it
  "{%- macro _fb_shown(e, rounded, with_unit, returns) -%}{%- set s = fb_s[e] -%}{%- set ns = namespace(v=s.state) -%}{%- if rounded and e.startswith('sensor.') and s.dp is defined and is_number(s.state) -%}{%- set ns.v = ('%.' ~ s.dp ~ 'f') | format(s.state | float) -%}{%- if ns.v.startswith('-') and ns.v | float == 0 -%}{%- set ns.v = ns.v[1:] -%}{%- endif -%}{%- endif -%}{%- set u = s.attributes.get('unit_of_measurement') if with_unit else none -%}{%- do returns(ns.v ~ ' ' ~ u if u else ns.v) -%}{%- endmacro -%}",
  '{%- set fb_shown = _fb_shown | as_function -%}',
  "{%- macro _fb_obj(e, returns) -%}{%- if e in fb_s -%}{%- set s = fb_s[e] -%}{%- do returns({'entity_id': e, 'domain': e.split('.')[0], 'object_id': e.split('.')[1], 'name': s.attributes.get('friendly_name', e), 'state': s.state, 'state_with_unit': fb_shown(e, true, true), 'attributes': s.attributes, 'last_changed': as_datetime(s.last_changed), 'last_updated': as_datetime(s.last_updated), 'last_reported': as_datetime(s.last_updated)}) -%}{%- elif e is string and '.' in e -%}{%- do returns(states[e.split('.')[0]][e.split('.')[1]]) -%}{%- endif -%}{%- endmacro -%}",
  '{%- set fb_obj = _fb_obj | as_function -%}',
  "{%- macro _fb_states(e, rounded=None, with_unit=False, returns=None) -%}{%- set r = with_unit if rounded is none else rounded -%}{%- if e in fb_s -%}{%- do returns(fb_shown(e, r, with_unit) if r or with_unit else fb_s[e].state) -%}{%- else -%}{%- do returns(states(e, rounded=r, with_unit=with_unit)) -%}{%- endif -%}{%- endmacro -%}",
  '{%- set fb_states = _fb_states | as_function -%}',
  "{%- macro _fb_is_state(e, v, returns) -%}{%- set x = fb_s[e].state if e in fb_s else states(e) -%}{%- do returns(x in v if (v is iterable and v is not string) else x == v) -%}{%- endmacro -%}",
  '{%- set fb_is_state = _fb_is_state | as_function -%}',
  "{%- macro _fb_state_attr(e, a, returns) -%}{%- do returns(fb_s[e].attributes.get(a) if e in fb_s else state_attr(e, a)) -%}{%- endmacro -%}",
  '{%- set fb_state_attr = _fb_state_attr | as_function -%}',
  "{%- macro _fb_is_state_attr(e, a, v, returns) -%}{%- do returns(fb_state_attr(e, a) == v) -%}{%- endmacro -%}",
  '{%- set fb_is_state_attr = _fb_is_state_attr | as_function -%}',
  "{%- macro _fb_has_value(e, returns) -%}{%- if e in fb_s -%}{%- do returns(fb_s[e].state not in ['unknown', 'unavailable']) -%}{%- else -%}{%- do returns(has_value(e)) -%}{%- endif -%}{%- endmacro -%}",
  '{%- set fb_has_value = _fb_has_value | as_function -%}',
  "{%- macro _fb_expand(a1=None, a2=None, a3=None, a4=None, a5=None, a6=None, a7=None, a8=None, returns=None) -%}{%- set ns = namespace(ids=[]) -%}{%- for a in ([a1, a2, a3, a4, a5, a6, a7, a8] | reject('none') | list) + (varargs | list) -%}{%- for x in (a if (a is iterable and a is not string and a is not mapping) else [a]) -%}{%- set ns.ids = ns.ids + [x if x is string else x.entity_id] -%}{%- endfor -%}{%- endfor -%}{%- do returns(expand(ns.ids) | map(attribute='entity_id') | map('apply', fb_obj) | list) -%}{%- endmacro -%}",
  '{%- set fb_expand = _fb_expand | as_function -%}',
  "{%- macro _fb_domain(d, returns) -%}{%- do returns(states[d] | map(attribute='entity_id') | map('apply', fb_obj) | list) -%}{%- endmacro -%}",
  '{%- set fb_domain = _fb_domain | as_function -%}',
  "{%- macro _fb_index(x, returns) -%}{%- if x is string and '.' in x -%}{%- do returns(fb_obj(x)) -%}{%- else -%}{%- do returns(fb_domain(x)) -%}{%- endif -%}{%- endmacro -%}",
  '{%- set fb_index = _fb_index | as_function -%}',
  "{%- macro _fb_all(returns) -%}{%- do returns(states | map(attribute='entity_id') | map('apply', fb_obj) | list) -%}{%- endmacro -%}",
  '{%- set fb_all = _fb_all | as_function -%}',
  "{%- macro _fb_now(returns) -%}{%- do returns((as_datetime(fb_t) | as_local) if fb_t else now()) -%}{%- endmacro -%}",
  '{%- set fb_now = _fb_now | as_function -%}',
  "{%- macro _fb_utcnow(returns) -%}{%- do returns(as_datetime(fb_t) if fb_t else utcnow()) -%}{%- endmacro -%}",
  '{%- set fb_utcnow = _fb_utcnow | as_function -%}',
  "{%- macro _fb_today_at(t='00:00', returns=None) -%}{%- set p = (t ~ ':0:0').split(':') -%}{%- do returns(fb_now().replace(hour=p[0] | int, minute=p[1] | int, second=p[2] | int, microsecond=0)) -%}{%- endmacro -%}",
  '{%- set fb_today_at = _fb_today_at | as_function -%}',
].join('');
export const SBX_FNS = ['states', 'is_state', 'state_attr', 'is_state_attr', 'has_value', 'expand', 'now', 'utcnow', 'today_at'];
// the template with its state functions renamed; leftovers: what in it still reads Home Assistant directly.
// Only Jinja expression/statement tags ({{ ... }}, {% ... %}) are rewritten; plain text, comments ({# ... #}),
// and quoted string literals inside Jinja are left untouched.
export function sbxRewrite(t) {
  const raw = String(t), left = new Set();
  const E = '([a-z_]+\\.[a-z0-9_]+)';
  const rewriteCode = (code) => {
    const lits = [];
    let s = '', i = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < code.length) {
          if (code[j] === '\\') { j += 2; continue; }
          if (code[j] === c) { j++; break; }
          j++;
        }
        const idx = lits.length;
        lits.push({ q: c, raw: code.slice(i, j), val: code.slice(i + 1, j - 1) });
        s += `\x01Q${idx}\x02`;
        i = j;
      } else { s += c; i++; }
    }
    // tests: x is is_state('on') → x is apply(fb_is_state, 'on')
    s = s.replace(/\bis\s+(not\s+)?(is_state|is_state_attr|has_value)\s*\(\s*\)/g, (m, n, f) => `is ${n || ''}apply(fb_${f})`);
    s = s.replace(/\bis\s+(not\s+)?(is_state|is_state_attr|has_value)\s*\(/g, (m, n, f) => `is ${n || ''}apply(fb_${f}, `);
    s = s.replace(/\bis\s+(not\s+)?has_value\b(?!\s*\()/g, (m, n) => `is ${n || ''}apply(fb_has_value)`);
    // filters: 'x' | states → 'x' | apply(fb_states)
    s = s.replace(/\|\s*(states|expand|has_value|state_attr)\s*\(\s*\)/g, (m, f) => `| apply(fb_${f})`);
    s = s.replace(/\|\s*(states|expand|has_value|state_attr)\s*\(/g, (m, f) => `| apply(fb_${f}, `);
    s = s.replace(/\|\s*(states|expand|has_value)\b(?!\s*\()/g, (m, f) => `| apply(fb_${f})`);
    // (0.39.0b12) one named in quotes, for each of a list: select('is_state', 'on') → select('apply', fb_is_state, 'on'), map('states') →
    // map('apply', fb_states). Left as they were, these read your home and not the sandbox, and nothing said so
    s = s.replace(/\b(select|reject|map)\s*\(\s*\x01Q(\d+)\x02/g, (m, f, idx) => {
      const n = lits[+idx].val;
      return (f === 'map' ? ['states', 'state_attr', 'has_value', 'expand', 'is_state', 'is_state_attr'] : ['is_state', 'is_state_attr', 'has_value']).includes(n) ? `${f}('apply', fb_${n}` : m;
    });
    s = s.replace(/\b(selectattr|rejectattr)(\s*\(\s*\x01Q\d+\x02\s*,\s*)\x01Q(\d+)\x02/g, (m, f, mid, idx) => (['is_state', 'is_state_attr', 'has_value'].includes(lits[+idx].val) ? `${f}${mid}'apply', fb_${lits[+idx].val}` : m));
    // states.light.kitchen, states['light.kitchen'] → fb_obj('light.kitchen'); states.light, states['light'] → fb_domain('light')
    s = s.replace(new RegExp('(?<![\\w.])states\\.' + E.replace('\\.', '\\.'), 'g'), (m, id) => `fb_obj('${id}')`);
    s = s.replace(/(?<![\w.])states\s*\[\s*\x01Q(\d+)\x02\s*\]/g, (m, idx) => {
      const v = lits[+idx].val;
      if (/^[a-z_]+\.[a-z0-9_]+$/.test(v)) return `fb_obj('${v}')`;
      if (/^[a-z_]+$/.test(v)) return `fb_domain('${v}')`;
      return m;
    });
    // (0.38.0rc20) states.light['kitchen'] → fb_obj('light.kitchen'); states.light[x] → fb_obj('light.' ~ (x)). Read
    // as the whole domain (the next line), these indexed a list with a name and gave nothing
    s = s.replace(/(?<![\w.])states\.([a-z_]+)\s*\[\s*\x01Q(\d+)\x02\s*\]/g, (m, d, idx) => (/^[a-z0-9_]+$/.test(lits[+idx].val) ? `fb_obj('${d}.${lits[+idx].val}')` : m));
    {
      const dsub = /(?<![\w.])states\.([a-z_]+)\s*\[/g;
      let out = '', from = 0, m0;
      while ((m0 = dsub.exec(s))) {
        let depth = 1, j = dsub.lastIndex;
        for (; j < s.length && depth; j++) { const ch = s[j]; if (ch === '[') depth++; else if (ch === ']') depth--; }
        if (depth) break;
        out += s.slice(from, m0.index) + `fb_obj('${m0[1]}.' ~ (` + s.slice(dsub.lastIndex, j - 1) + '))';
        from = j; dsub.lastIndex = j;
      }
      s = out + s.slice(from);
    }
    s = s.replace(/(?<![\w.])states\.([a-z_]+)(?![\w.(])/g, (m, d) => `fb_domain('${d}')`);
    // calls: is_state( → fb_is_state(
    s = s.replace(new RegExp('(?<![\\w.])(' + SBX_FNS.join('|') + ')\\s*\\(', 'g'), (m, f) => `fb_${f}(`);
    // states[anything] → fb_index(anything): an entity or a domain, looked up when it renders
    const sub = /(?<![\w.'"])states\s*\[/g;
    let out = '', from = 0, m0;
    while ((m0 = sub.exec(s))) {
      let depth = 1, j = sub.lastIndex;
      for (; j < s.length && depth; j++) {
        const ch = s[j];
        if (ch === '[') depth++; else if (ch === ']') depth--;
      }
      if (depth) break;
      out += s.slice(from, m0.index) + 'fb_index(' + s.slice(sub.lastIndex, j - 1) + ')';
      from = j; sub.lastIndex = j;
    }
    s = out + s.slice(from);
    // every state at once: states | ..., for x in states
    s = s.replace(/(?<![\w.'"])states(?![\w(.[])/g, 'fb_all()');
    if (/(?<![\w.'"])states(?![\w(])/.test(s)) left.add('states');
    ['closest', 'distance', 'state_translated', 'device_attr', 'is_device_attr'].forEach((f) => { if (new RegExp('(?<![\\w.])' + f + '\\b').test(s)) left.add(f); });
    if (/\|\s*(closest|state_translated)\b/.test(s)) left.add('filter');
    return s.replace(/\x01Q(\d+)\x02/g, (m, idx) => lits[+idx].raw);
  };
  // tokenize Jinja blocks: {# comment #}, {{ expr }}, {% stmt %}; plain text stays untouched
  let res = '', pos = 0;
  while (pos < raw.length) {
    const next = raw.indexOf('{', pos);
    if (next < 0 || next + 1 >= raw.length) { res += raw.slice(pos); break; }
    const ch = raw[next + 1];
    if (ch !== '{' && ch !== '%' && ch !== '#') { res += raw.slice(pos, next + 1); pos = next + 1; continue; }
    res += raw.slice(pos, next);
    if (ch === '#') {
      const end = raw.indexOf('#}', next + 2);
      if (end < 0) { res += raw.slice(next); break; }
      res += raw.slice(next, end + 2);
      pos = end + 2;
      continue;
    }
    const close = ch === '{' ? '}}' : '%}';
    let j = next + 2, q = null, end = -1;
    while (j < raw.length) {
      const c = raw[j];
      if (q) { if (c === '\\') { j += 2; continue; } if (c === q) q = null; j++; continue; }
      if (c === "'" || c === '"') { q = c; j++; continue; }
      if (c === close[0] && raw[j + 1] === close[1]) { end = j; break; }
      j++;
    }
    if (end < 0) { res += raw.slice(next); break; }
    // (0.36.4, D17) {% raw %} … {% endraw %}: text, as Jinja reads it, kept exactly as written
    if (ch === '%' && /^[-+]?\s*raw\s*[-+]?$/.test(raw.slice(next + 2, end))) {
      const er = /\{%[-+]?\s*endraw\s*[-+]?%\}/g;
      er.lastIndex = end + 2;
      const m = er.exec(raw);
      if (!m) { res += raw.slice(next); break; }
      res += raw.slice(next, m.index + m[0].length);
      pos = m.index + m[0].length;
      continue;
    }
    let openEnd = next + 2, closeStart = end;
    if (raw[openEnd] === '-' || raw[openEnd] === '+') openEnd++;
    if (closeStart > openEnd && (raw[closeStart - 1] === '-' || raw[closeStart - 1] === '+')) closeStart--;
    res += raw.slice(next, openEnd) + rewriteCode(raw.slice(openEnd, closeStart)) + raw.slice(closeStart, end + 2);
    pos = end + 2;
  }
  return { text: res, leftovers: [...left] };
}
