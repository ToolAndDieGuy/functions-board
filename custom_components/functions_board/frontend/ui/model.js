import { analyze, bothWays, conflictProblems, ENTITY_RE, EXACT_RE, findConflicts, findProblems, ICONS, loopEdges, markProblems, NH, NW, ROLE_RANK, T, TARGET_KEYS, TGT_RE, toList, TPL_RE, XH, XW } from '../lib/index.js';

// Home Assistant's descriptions of its triggers and conditions, kept for the next board on this page
let DESC = null;
// the entities asked about in one message (the integration's MAX_SOURCES)
const ASK_MAX = 500;

export const modelPart = {
    /* ======================================================================================================
       part: model: the function read: each config, what its automations and scripts start from, read and change, what its
       helpers follow, and the boxes and arrows made of that (_model, core's). Reads only.
       ====================================================================================================== */

    async _fetchConfig(entityId) {
      // a saved version's own configs, while its tab is open
      const V = this._ver, it = V && V.snap.items[entityId];
      if (it && it.cfg && /^(automation|script)\./.test(entityId)) return this._verCfg(entityId, it);
      return this._liveConfig(entityId);
    },
    // what Home Assistant holds now, whatever tab is open (0.36.4, D27: the whole home's reads never take a version's).
    // Configs are kept for a minute; saving, reloading or closing the editor drawer makes them stale, and one read before
    // that is never taken as current (the store)
    // (0.36.5) if it kept changing while it was read, the newest read is given: these reads are for showing and analysing;
    // what writes reads Home Assistant itself just before (the Recorder, restore, Replace)
    // (0.37.0rc3) A piece seen in the registry before it had a state is read as having no config (_readConfig), and
    // the store keeps that answer a minute. Once its state is there the answer is out of date: it is asked again.
    _cfgSeen(entityId) {
      if (!this._noState || !this._noState.has(entityId) || !this._hass.states[entityId]) return false;
      this._noState.delete(entityId);
      this._store.changed('cfg:' + entityId);
      return true;
    },
    // (from the states' own tick, just before the boxes follow their states: a box that has a state now is built
    // again there, and reads its config afresh)
    _cfgLate() { if (this._noState && this._noState.size) [...this._noState].forEach((id) => this._cfgSeen(id)); },
    async _liveConfig(entityId) {
      this._cfgSeen(entityId);
      try { return await this._store.asOfNow('cfg:' + entityId, 60000); }
      catch (e) { if (e && e.code === 'still_changing') return this._store.get('cfg:' + entityId); throw e; }
    },
    async _readConfig(entityId) {
      // one in the registry that isn't loaded (left over, disabled, its YAML gone) has no config to read: Home
      // Assistant answers not_found, which would be reported as a failure every time (the problems list shows it)
      if (!this._hass.states[entityId]) { (this._noState || (this._noState = new Set())).add(entityId); return null; }
      const d = entityId.split('.')[0];
      let cfg = null;
      const ask = async () => { const r = await this._ws({ type: d + '/config', entity_id: entityId }, { optional: 'reported below unless it was deleted while it was read' }); return r && r.config ? r.config : null; };
      try {
        try { cfg = await ask(); }
        catch (e) {
          // deleted while it was read (an Undo, another board, Home Assistant's editor): its state goes a moment after
          // its config, and that's no failure. Still there a moment later, it was put back meanwhile (after 0.38.0:
          // deleted, and Undo): it is read again. Anything else is reported
          if (!e || e.code !== 'not_found' || (await this._clock.sleep(1500)) === false) throw e;
          if (!this._hass.states[entityId]) return null;
          cfg = await ask();
        }
      } catch (e) {
        this._ha.report('ws', d + '/config', e);
        return null;
      }
      const bp = cfg && cfg.use_blueprint;
      if (bp && bp.path) {
        // a blueprint automation/script stores only its inputs: ask Home Assistant for the filled-in config to read the wiring
        try {
          const r = await this._ws({ type: 'blueprint/substitute', domain: d, path: bp.path, input: bp.input || {} });
          if (r && r.substituted_config) cfg = Object.assign({}, r.substituted_config, { alias: cfg.alias, id: cfg.id, use_blueprint: bp });
        } catch (e) { /* keep the inputs-only config: the box shows, without arrows */ }
      }
      return cfg;
    },

    async _buildModel(label) {
      const token = ++this._token;
      const nodes = new Map(), edges = new Map(), tgts = [];
      const V = this._ver && this._ver.label === label ? this._ver : null;
      const members = V ? V.snap.members.filter((k) => !k.startsWith('device:')) : this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id);
      const devs = V ? V.snap.members.filter((k) => k.startsWith('device:')) : this._devs.filter((d) => (d.labels || []).includes(label)).map((d) => 'device:' + d.id);
      members.concat(devs).forEach((k) => {
        const n = this._mkNode(k, 'member');
        // its name as it was when the version was saved (renamed or deleted since)
        const it = V && V.snap.items[k];
        if (it && (it.cfg && it.cfg.alias || it.name)) n.name = (it.cfg && it.cfg.alias) || it.name;
        nodes.set(k, n);
      });
      const known = (x) => this._known(x);
      const logic = members.filter((e) => e.startsWith('automation.') || e.startsWith('script.'));
      const cfgs = await Promise.all(logic.map((e) => this._fetchConfig(e)));
      const an = logic.map((e, i) => (cfgs[i] ? analyze(cfgs[i], e.startsWith('script.'), known) : null));
      let sug = [];
      if (this._flt(label).suggest) {
        // Related = any automation or script outside the function whose config references a member
        // (triggers on it, checks it, changes it, or calls it). Reads every config: ~30 ms for 120 items.
        const memberSet = new Set(members.concat(devs));
        // on a saved version's board, what's in the function now isn't "related" (it was added since)
        const now = V ? new Set(this._verMembers(label)) : null;
        const all = this._logicIds().filter((e) => !memberSet.has(e) && !(now && now.has(e)));
        const cf = await Promise.all(all.map((e) => this._fetchConfig(e)));
        all.forEach((e, i) => {
          if (!cf[i]) return;
          const a = analyze(cf[i], e.startsWith('script.'), known);
          const hits = new Set(a.refs.map((r) => r.ref).filter((r) => memberSet.has(r)));
          if (hits.size) sug.push({ e, a, n: hits.size });
        });
        sug.sort((x, y) => y.n - x.n);
        sug = sug.slice(0, 20);
      }
      // area, floor and label targets (including any target.exclude refs), resolved by Home Assistant itself (2.2)
      const exKeys = (r) => (r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : []);
      await this._resolveTargets(an.concat(sug.map((x) => x.a)).flatMap((a) => (a ? a.refs.flatMap((r) => (TGT_RE.test(r.ref) ? [r.ref] : []).concat(exKeys(r))) : [])));
      logic.forEach((e, i) => { if (an[i]) this._wire(e, an[i], nodes, edges, false, tgts); });
      sug.forEach(({ e, a }) => {
        const existing = nodes.get(e);
        if (existing && existing.kind === 'member') return;
        nodes.set(e, this._mkNode(e, 'suggest'));
        this._wire(e, a, nodes, edges, true, tgts);
      });
      // scenes and groups change their members (2.4), unseen; derived helpers read their inputs (2.3)
      const held = this._wireGroups(nodes);
      await this._wireSources(nodes, edges);
      // members no automation or script anywhere refers to (4.6)
      const refs = await this._globalRefs();
      nodes.forEach((n, k) => {
        if (n.kind !== 'member' || k.startsWith('automation.')) return;
        n.unref = refs ? !refs.has(k) : false;
      });
      // a target's entities that are on the board get their own arrow too
      tgts.forEach(({ src, r, ref, suggest }) => this._targetEntities(ref, r).forEach((id) => {
        const t = nodes.get(id);
        if (id !== src && t && (!suggest || t.kind === 'member')) this._link(edges, src, id, r, ref);
      }));
      if (token !== this._token) return null;
      const list = [...edges.values()];
      const writers = new Map();
      list.forEach((e) => {
        if (e.role === 'action' || e.role === 'call') {
          const w = writers.get(e.to) || new Set(); w.add(e.from); writers.set(e.to, w);
        }
      });
      nodes.forEach((n, k) => { n.writers = writers.has(k) ? [...writers.get(k)].filter((x) => /^(automation|script)\./.test(x)).length : 0; });
      // loops are found on the entities behind area, floor and label targets, not on the target boxes:
      // motion in the nursery turning on the nursery's lights is no loop (2.2)
      const plain = list.filter((e) => !TGT_RE.test(e.from) && !TGT_RE.test(e.to)), extra = held.slice();
      tgts.forEach(({ src, r, ref, suggest }) => {
        if (suggest) return;
        const inbound = r.role === 'trigger' || r.role === 'condition';
        this._targetEntities(ref, r).forEach((id) => {
          if (id === src) return;
          const from = inbound ? id : src, to = inbound ? src : id;
          if (edges.has(from + '>' + to)) return;
          extra.push({ id: from + '>' + to + '|' + ref, from, to, role: r.role, svcs: new Set(r.svc ? [r.svc] : []), tfs: r.role === 'trigger' && r.tf ? [r.tf] : [], anyTrig: r.role === 'trigger' && !r.tf, box: inbound ? ref + '>' + src : src + '>' + ref });
        });
      });
      const keys = new Set([...nodes.keys()].filter((k) => !TGT_RE.test(k)));
      extra.forEach((e) => { keys.add(e.from); keys.add(e.to); });
      const loops = loopEdges([...keys], plain.concat(extra));
      list.forEach((e) => { e.loop = loops.has(e.id); });
      extra.forEach((e) => { if (loops.has(e.id) && edges.has(e.box)) edges.get(e.box).loop = true; });
      // Node-RED flows that use the function's pieces (2.7), only while that switch is on
      await this._nrNodes(nodes, list);
      // test buttons and monitor boxes kept in the layout (Phase 9), after the loop check: they are no part of it
      this._toolNodes(label, nodes, list);
      // what its automations and scripts point at that isn't there or can't work (0.9.0); a saved version is
      // judged against today's home too, since that's where it would be restored
      const found = findProblems(logic.map((e, i) => ({ key: e, refs: an[i] ? an[i].refs : [], both: bothWays(cfgs[i]) })), members.concat(devs), this._probCtx(label))
        .concat(this._fnConflicts(logic, an.map((x) => (x ? x.refs : [])), cfgs));
      // what was dismissed counts nowhere: not on the board, not in the list (a version shows everything)
      const sp = V ? { shown: found, hidden: [] } : this._splitProbs(label, found, (k) => !k.startsWith('q|') && !k.startsWith('c_'));
      markProblems(nodes, list, sp.shown);
      if (!V) this._noteProblems(label, sp.shown);
      return { label, turn: token, name: this._fnName(label), nodes, edges: list, problems: sp.shown, dismissed: sp.hidden, ignored: sp.ignored || [] };
    },

    // its automations commanding the same entity opposite ways from the same cause (0.25.0, lib/health.js): worth a look
    _fnConflicts(ids, refs, cfgs) {
      return conflictProblems(findConflicts(ids.map((e, i) => ({ id: e, refs: refs[i] || [], cfg: cfgs[i] || null })), (r) => this._reached(r)));
    },
    // every entity, device and script that any automation or script refers to (cached with the configs)
    async _globalRefs() {
      if (this._grefs && Date.now() - this._grefsAt < 60000) return this._grefs;
      const all = this._logicIds();
      const cfgs = await Promise.all(all.map((e) => this._fetchConfig(e)));
      const set = new Set(), known = (x) => this._known(x), tg = [];
      all.forEach((e, i) => {
        if (!cfgs[i]) return;
        analyze(cfgs[i], e.startsWith('script.'), known).refs.forEach((r) => { if (r.ref !== e) { set.add(r.ref); if (TGT_RE.test(r.ref)) tg.push(r); } });
      });
      await this._resolveTargets(tg.flatMap((r) => [r.ref].concat(r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : [])));
      tg.forEach((r) => this._targetEntities(r.ref, r).forEach((id) => set.add(id)));
      // a device counts as used when an automation names it or one of its entities
      this._ents.forEach((e) => { if (e.device_id && set.has(e.entity_id)) set.add('device:' + e.device_id); });
      this._grefs = set; this._grefsAt = Date.now();
      return set;
    },
    // every automation and script that exists; a registry entry left over from a deleted one shows as a
    // restored, unavailable state and has no config to read
    _logicIds() {
      return Object.entries(this._hass.states).filter(([k, st]) => /^(automation|script)\./.test(k) && !(st.attributes && st.attributes.restored)).map(([k]) => k);
    },
    // one merged edge per pair: the strongest role wins, services and trigger filters accumulate
    _link(edges, a, b, r, via) {
      const inbound = r.role === 'trigger' || r.role === 'condition' || r.role === 'source';
      const from = inbound ? b : a, to = inbound ? a : b, id = from + '>' + to;
      let e = edges.get(id);
      if (!e) { e = { id, from, to, role: r.role, svcs: new Set(r.svc ? [r.svc] : []), tfs: [], anyTrig: false, via: via || null, lookup: r.via === 'vars' }; edges.set(id, e); }
      else { if (ROLE_RANK[r.role] > ROLE_RANK[e.role]) e.role = r.role; if (r.svc) e.svcs.add(r.svc); if (r.via !== 'vars') e.lookup = false; }
      if (r.role === 'trigger') { if (r.tf) e.tfs.push(r.tf); else e.anyTrig = true; }
      // for the developer tools: the conditions to test, templates to show live, triggers and actions to replay
      if (r.cond != null && !(e.conds || []).some((x) => x.c === r.cond)) (e.conds || (e.conds = [])).push({ c: r.cond, i: r.cidx });
      if (r.tpl) (e.tpls || (e.tpls = new Set())).add(r.tpl);
      if (r.trig && !(e.trigs || []).some((x) => x.t === r.trig)) (e.trigs || (e.trigs = [])).push({ t: r.trig, i: r.tidx });
      if (r.act && !(e.acts || []).includes(r.act)) (e.acts || (e.acts = [])).push(r.act);
      return e;
    },
    _wire(src, a, nodes, edges, suggest, tgts) {
      const { refs, badges } = a;
      const n = nodes.get(src);
      if (n) n.badges = badges;
      for (const r of refs) {
        const ref = r.ref;
        if (ref === src) continue;
        if (TGT_RE.test(ref)) {
          if (!suggest && !nodes.has(ref)) nodes.set(ref, this._mkNode(ref, 'outside'));
          if (!suggest) this._link(edges, src, ref, r);
          tgts.push({ src, r, ref, suggest });
          continue;
        }
        if (suggest) { const t = nodes.get(ref); if (!t || t.kind !== 'member') continue; }
        if (!nodes.has(ref)) nodes.set(ref, this._mkNode(ref, 'outside'));
        if (ref.startsWith('nact:') && r.title) { const bn = nodes.get(ref); bn.title = r.title; bn.name = T('button_3', { title: r.title }); }
        if (r.from && nodes.has(r.from)) this._link(edges, r.from, ref, r);  // a button hangs off its notification
        else this._link(edges, src, ref, r);  // _link points triggers and checks into src
      }
    },
    // what each purpose-specific trigger and condition can target (Home Assistant's triggers.yaml), read once
    async _loadDescriptions() {
      if (this._trigDesc) return;
      if (DESC) { [this._trigDesc, this._condDesc] = DESC; return; }
      const get = (type) => new Promise((resolve) => {
        let done = false, unsub = null;
        const fin = (v) => { if (done) return; done = true; this._clock.cancel(to); resolve(v || {}); this._ha.drop(unsub); };
        unsub = this._haConn.subscribeMessage((m) => fin(m), { type }, { fallback: null }).then((u) => { if (!u) fin({}); return u; });
        const to = this._clock.deadline(4000, () => fin({}));
      });
      [this._trigDesc, this._condDesc] = await Promise.all([get('trigger_platforms/subscribe'), get('condition_platforms/subscribe')]);
      if (Object.keys(this._trigDesc).length && Object.keys(this._condDesc).length) DESC = [this._trigDesc, this._condDesc];
    },
    async _resolveTargets(keys) {
      const todo = [...new Set(keys)].filter((k) => !this._tgt.has(k));
      await Promise.all(todo.map(async (k) => {
        const i = k.indexOf(':'), kind = k.slice(0, i), id = k.slice(i + 1);
        const field = { area: 'area_id', floor: 'floor_id', label: 'label_id' }[kind];
        try {
          const r = await this._ws({ type: 'extract_from_target', target: { [field]: [id] } });
          this._tgt.set(k, { entities: (r && r.referenced_entities) || [] });
        } catch (e) { this._tgt.set(k, { entities: [] }); }
      }));
    },
    // a target's entities, narrowed to what the action or trigger can touch: light.turn_on on an area means
    // its lights; door.opened on an area means its door sensors (Home Assistant's own trigger description)
    _targetEntities(ref, r) {
      const t = this._tgt.get(ref);
      if (!t) return [];
      let ids = t.entities;
      if (r.sdom && r.sdom !== 'homeassistant') ids = ids.filter((id) => id.startsWith(r.sdom + '.'));
      else if (r.kind && r.kind.includes('.')) {
        const desc = (r.role === 'trigger' ? this._trigDesc : this._condDesc) || {};
        const d = desc[r.kind], filt = d && d.target && d.target.entity ? toList(d.target.entity) : null;
        if (filt) {
          ids = ids.filter((id) => filt.some((f) => {
            if (f.domain && !toList(f.domain).includes(id.split('.')[0])) return false;
            if (f.device_class) {
              const st = this._hass.states[id], reg = this._entMap.get(id);
              const dc = (st && st.attributes.device_class) || (reg && (reg.device_class || reg.original_device_class));
              if (!toList(f.device_class).includes(dc)) return false;
            }
            return true;
          }));
        } else {
          const dom = r.kind.split('.')[0];
          if (ids.some((id) => id.startsWith(dom + '.'))) ids = ids.filter((id) => id.startsWith(dom + '.'));
        }
      }
      if (r.ex && typeof r.ex === 'object') {
        const drop = new Set();
        toList(r.ex.entity_id).forEach((x) => { if (typeof x === 'string') x.split(',').map((s) => s.trim()).filter((s) => EXACT_RE.test(s)).forEach((s) => drop.add(s)); });
        toList(r.ex.device_id).forEach((d) => { if (typeof d === 'string') this._ents.forEach((e) => { if (e.device_id === d) drop.add(e.entity_id); }); });
        Object.entries(TARGET_KEYS).forEach(([k, pre]) => toList(r.ex[k]).forEach((x) => {
          const et = typeof x === 'string' && this._tgt.get(pre + ':' + x);
          if (et) et.entities.forEach((id) => drop.add(id));
        }));
        if (drop.size) ids = ids.filter((id) => !drop.has(id));
      }
      return ids;
    },
    // scenes and groups (2.4) draw no arrows to what they set or hold (0.11.1): arrows to only the ones on the board
    // for other reasons read as if that were all they do. Their box says how many; their arrows are the ones into what
    // triggers on them or reads them, and clicking one shows the rest. What they change still counts for loops: the
    // unseen links to their members on the board are returned for the loop check (a sensor group is read from its
    // members; the rest change theirs)
    _wireGroups(nodes) {
      const READ_ONLY = new Set(['binary_sensor', 'sensor', 'event']), held = [];
      [...nodes.keys()].forEach((k) => {
        const st = this._hass.states[k];
        if (!st || k.includes(':')) return;
        const dom = k.split('.')[0], reg = this._entMap.get(k);
        if (dom !== 'scene' && dom !== 'group' && !(reg && reg.platform === 'group')) return;
        const list = [...new Set(toList(st.attributes.entity_id).filter((x) => typeof x === 'string' && x !== k))];
        if (dom === 'scene') nodes.get(k).setN = list.length; else nodes.get(k).memN = list.length;
        list.forEach((m) => {
          if (!nodes.has(m)) return;
          const [from, to, role] = READ_ONLY.has(dom) ? [m, k, 'source'] : [k, m, 'action'];
          held.push({ id: from + '>' + to + '|held', from, to, role, svcs: new Set(), tfs: [], anyTrig: false });
        });
      });
      return held;
    },
    // what these entities read, and the rule each follows it by (functions_board/sources), asked for those not known yet. (Of those there
    // are: a name in a template that is no entity's, sensor.a__b, had the integration refuse the question for all of them)
    async _askSources(ids) {
      if (this._storeMode !== 'shared') return;
      const ask = [...new Set(ids)].filter((k) => !this._src.has(k) && (k.startsWith('mqtt:') || (EXACT_RE.test(k) && !/^(automation|script|scene|group)\./.test(k) && (this._hass.states[k] || this._entMap.has(k)))));
      for (let i = 0; i < ask.length; i += ASK_MAX) {
        const part = ask.slice(i, i + ASK_MAX);
        try {
          const r = await this._ws({ type: 'functions_board/sources', entity_ids: part });
          part.forEach((k) => this._src.set(k, (r && r.sources && r.sources[k]) || null));
        } catch (e) { part.forEach((k) => this._src.set(k, null)); }
      }
    },
    // (0.39.0b11) the helpers a run has to work out, each with its rule: the function's own, what the configurations name (cfgs:
    // [[id, cfg]]), `more` (what a check starts from, what an expectation or a rule names), and what those go by in turn, however far.
    // Just these, whether the sandbox runs or a check. It was every helper the board had looked at so far: what came of a run hung on
    // which functions had been open before it, and its answer on all of the home's helpers. → id → { rule, reads }
    async _followRules(label, cfgs, more, states) {
      const refs = cfgs.flatMap(([id, cfg]) => (cfg ? analyze(cfg, id.startsWith('script.'), (x) => this._known(x)).refs : [])), out = {}, seen = new Set();
      await this._reachPrep(refs);
      let ask = this._ents.filter((e) => (e.labels || []).includes(label)).map((e) => e.entity_id).concat(refs.flatMap((r) => [r.ref, ...this._reached(r)]), more);
      // (a thermostat made of a switch and a sensor turns that switch by itself, whether anything here names it or not)
      // (one written in YAML may be in no registry: it is asked of those of its kind that aren't)
      const drive = this._ents.filter((e) => ['generic_thermostat', 'generic_hygrostat'].includes(e.platform)).map((e) => e.entity_id).concat(Object.keys(states).filter((k) => /^(climate|humidifier)\./.test(k) && !this._entMap.has(k)));
      await this._askSources(drive);
      while (ask.length) {
        ask = [...new Set(ask)].filter((k) => k && !seen.has(k));
        ask.forEach((k) => seen.add(k));
        const by = drive.filter((k) => !seen.has(k) && ((this._src.get(k) || {}).entities || []).some((x) => !x.startsWith('sensor.') && ask.includes(x)));
        by.forEach((k) => { seen.add(k); ask.push(k); });
        await this._askSources(ask);
        ask = ask.flatMap((k) => {
          const x = states[k] && this._src.get(k);
          if (!x || !x.rule) return [];
          out[k] = { rule: x.rule, reads: x.entities, all: !!(x.all || x.domains.length) };
          // (and what it does: a template switch's own actions)
          return toList(x.entities).concat(JSON.stringify(x.rule).match(ENTITY_RE) || []);
        });
      }
      return out;
    },
    async _wireSources(nodes, edges) {
      if (this._storeMode !== 'shared') return;
      // members, helpers, template entities, and MQTT entities (what topics they follow, 0.11.3), wherever they are
      // (0.39.1) and a topic's box: the device it is one of
      const may = new Set([...nodes].filter(([k, n]) => k.startsWith('mqtt:') || n.kind === 'member' || this._scopeOf(k) === 'helpers' || ['template', 'mqtt'].includes((this._entMap.get(k) || {}).platform)).map(([k]) => k));
      await this._askSources(may);
      const topics = new Map();
      [...nodes.entries()].forEach(([k, n]) => {
        // (another the board happens to have asked about, for a check say, draws no arrow it wouldn't have drawn before that)
        // (nor does a person, from the phones they are known by)
        const s = may.has(k) && !k.startsWith('person.') ? this._src.get(k) : null;
        if (!s) return;
        if (k.startsWith('mqtt:')) { if (this._devMap.has(s.device)) topics.set(s.device, (topics.get(s.device) || []).concat(n)); return; }
        n.reads = s;
        s.entities.forEach((src) => {
          if (!nodes.has(src)) {
            if (n.kind !== 'member' || !(this._hass.states[src] || this._entMap.has(src))) return;
            nodes.set(src, this._mkNode(src, 'outside'));
          }
          this._link(edges, k, src, { role: 'source', svc: '' });
        });
        // an MQTT entity follows its topics: an arrow from each topic's box on the board (one a message is published
        // to, or a trigger listens on: the same topic, not a wildcard that also matches it)
        toList(s.topics).forEach((tp) => { if (nodes.has('mqtt:' + tp)) this._link(edges, k, 'mqtt:' + tp, { role: 'source', svc: '' }); });
      });
      // (several of one device: each with what its topic has more than they all have, "Hall switch" and "Hall switch · set")
      topics.forEach((list, id) => {
        const d = this._devMap.get(id), name = d.name_by_user || d.name, parts = list.map((n) => n.key.slice(5).split('/'));
        let same = 0;
        while (parts.every((p) => p.length > same && p[same] === parts[0][same])) same++;
        if (name) list.forEach((n, i) => { const more = parts[i].slice(same).join('/'); n.device = id; n.name = more ? `${name} · ${more}` : name; });
      });
    },

    _mkNode(key, kind) {
      const n = { key, kind, badges: new Set(), writers: 0, x: 0, y: 0 };
      if (key.startsWith('device:')) {
        const d = this._devMap.get(key.slice(7));
        n.domain = 'device'; n.name = d ? d.name_by_user || d.name || T('device') : T('unknown_device'); n.icon = 'mdi:devices';
      } else if (key.startsWith('svc:')) {
        n.domain = 'service'; n.name = key.slice(4);
        n.icon = key.startsWith('svc:notify.') ? 'mdi:message-arrow-right-outline' : 'mdi:cog-play-outline';
      } else if (key.startsWith('event:')) {
        n.domain = 'event'; n.name = key.slice(6); n.icon = 'mdi:broadcast';
      } else if (key.startsWith('mqtt:')) {
        n.domain = 'mqtt'; n.name = key.slice(5); n.icon = 'mdi:access-point-network';
      } else if (key.startsWith('nact:')) {
        n.domain = 'button_press'; n.name = T('button_2', { key: key.slice(5) }); n.icon = 'mdi:gesture-tap-button';
      } else if (TGT_RE.test(key)) {
        const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
        const reg = kind === 'area' ? this._areaMap && this._areaMap.get(id) : kind === 'floor' ? this._floorMap && this._floorMap.get(id) : this._labelMap.get(id);
        const t = this._tgt.get(key), cnt = t ? t.entities.length : 0;
        n.domain = kind; n.name = ((reg && reg.name) || id) + ` (${cnt})`;
        n.icon = (reg && reg.icon) || { area: 'mdi:texture-box', floor: 'mdi:home-floor-1', label: 'mdi:label-outline' }[kind];
        n.targets = t ? t.entities : [];
      } else {
        n.domain = key.split('.')[0];
        const st = this._hass.states[key], reg = this._entMap.get(key);
        n.name = (st && st.attributes.friendly_name) || (reg && (reg.name || reg.original_name)) || key;
        n.icon = (reg && reg.icon) || (st && st.attributes.icon) || ICONS[n.domain] || 'mdi:shape-outline';
      }
      const small = kind === 'outside';
      n.w = small ? XW : NW; n.h = small ? XH : NH;
      return n;
    },
    // what a reference reaches past its own name (0.16.2): an area, floor or label target, its entities (filtered as the
    // trigger or condition reads them); an action on a device, that device's entities of the action's domain. Where used
    // and the delete dialogs both ask; _reachPrep(refs) first, so the area, floor and label targets are resolved.
    async _reachPrep(refs) {
      const exKeys = (r) => (r.ex && typeof r.ex === 'object' ? Object.entries(TARGET_KEYS).flatMap(([k, pre]) => toList(r.ex[k]).filter((x) => typeof x === 'string' && x && !TPL_RE.test(x)).map((x) => pre + ':' + x)) : []);
      await this._resolveTargets(refs.flatMap((r) => (TGT_RE.test(r.ref) ? [r.ref].concat(exKeys(r)) : [])));
    },
    _reached(r) {
      if (TGT_RE.test(r.ref)) return this._targetEntities(r.ref, r);
      if (r.role === 'action' && r.ref.startsWith('device:')) {
        if (r.act && (r.act.entity_id != null || (r.act.target && r.act.target.entity_id != null))) return [];
        const d = r.ref.slice(7);
        return this._ents.filter((x) => x.device_id === d && (!r.sdom || r.sdom === 'homeassistant' || x.entity_id.startsWith(r.sdom + '.'))).map((x) => x.entity_id);
      }
      return [];
    },
};
