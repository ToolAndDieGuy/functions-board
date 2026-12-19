/* ---------- the board's map (0.37.0, the registry) ----------
   Every module of the board in one place, with what it offers the others and what it uses of theirs.

   The board's class is in parts (0.10.0): each a block of its methods under a "part:" heading, in its own ui/<part>.js
   (core in board-core.js). For each part:
     owns    its own state: used only by its own code (its plug() makes it when the board starts; _relang clears
             it). What no part owns is core's shared state (the store and its maps, the open function and its
             model, the board's modes, the page).
     offers  its public surface, written by hand: the methods another part (or core) may use. Anything else is the
             part's own business and can change freely.
   CORE.offers is core's surface for the parts, the same way.

   USES is the dependency log: for every part (core too), whose methods it uses, by name. It is written by
   scripts/gen_registry.js from the code and never by hand, and LIBS the same for the library's imports.

   tests/static.test.js holds all of it on every push: a part uses only what another offers; everything offered is
   used; USES and LIBS are what the code does. So a new dependency is two visible lines in this file (the method
   offered, the use logged), and what a change can reach is read off the map. A new part is its own file (with its
   plug(): its state, its buttons' actions, what it hears, its pages), its line where the parts are mixed in
   (functions-board.js) and its entry here; nothing in core names it. Nothing loads this file in the browser: it is for people, the tests and the tools.

   Adding a use of another part's method: if it isn't offered yet, add it to that part's offers (think first: is it
   meant for others?), then run  node scripts/gen_registry.js.  Removing the last use of an offered method: take it
   out of offers. */
export const PARTS = {
  list: {
    owns: ['_findQ'],
    offers: ['_findClear', '_findGo', '_fnName', '_renderList'],
  },
  functions: {
    owns: ['_watch', '_fnIcon', '_fnColor'],
    offers: ['_captureMatch', '_captured', '_deleteFnDialog', '_deleteGo', '_deleteItemDialog', '_deleteItems',
      '_dropCategories', '_endCapture', '_fnModal', '_hideFunction', '_isWatched', '_label', '_labelCount',
      '_labelMany', '_labelStep', '_resumeCapture', '_rewatch', '_saveFn', '_takeOff', '_unlabel'],
  },
  manager: {
    owns: ['_mgr', '_pick'],
    offers: ['_leftAddMenu', '_leftNew', '_leftTo', '_openManager', '_pickIcon', '_pickIndex', '_scanRoles'],
  },
  problems: {
    owns: ['_probs', '_checkRes', '_probScanning', '_chkEdit', '_probMore'],
    offers: ['_applyCheckProblems', '_checkCompact', '_checkName', '_checkResOf', '_checkStart', '_checksSoon',
      '_chkStepText', '_clearCheckRes', '_conflictText', '_noteProblems', '_openProblems', '_probBadge', '_probChip',
      '_probCount', '_probCtx', '_probDismiss', '_probSig', '_probText', '_probTitle', '_renderChecks', '_runChecks',
      '_scanProblems', '_splitProbs'],
  },
  tools: {
    owns: ['_pendingTest', '_tw', '_monSubs', '_monData', '_monCount', '_monKind', '_testLog', '_msgs', '_impactTok'],
    offers: ['_canTest', '_condTitle', '_monitorDlg', '_mountFields', '_openImpact', '_renderMons', '_renderWhy',
      '_startMonitors', '_stopMonitors', '_stopWatches', '_testConds', '_testCondsSoon', '_testDialog', '_testsSince',
      '_toolHTML', '_toolNodes', '_watchDrawer', '_watchModal', '_watching'],
  },
  debug: {
    owns: ['_dbg', '_dbgSel', '_dbgFlt', '_dbgSeq'],
    offers: ['_dbgFollow', '_dbgNote', '_dbgOnly', '_dbgResume', '_dbgStates', '_dbgStep', '_dbgStop', '_loadRuns',
      '_openDebug', '_showRun'],
  },
  arrows: {
    owns: ['_arw', '_tt'],
    offers: ['_arwDone', '_clearEdgeSel', '_edgeHover', '_edgeHoverEnd', '_edgeTitle', '_endLink', '_linkDialog',
      '_linkMove', '_linkPreview', '_startLink', '_ttPointerMove', '_ttPointerOut'],
  },
  sandbox: {
    owns: [],
    offers: ['_clearLit', '_devIdsIn', '_devOfEnt', '_devTrigs', '_entOfReg', '_flowArea', '_flowGo', '_flowPlay',
      '_flowStep', '_lightSteps', '_litBar', '_openLitTrace', '_openSandbox', '_paintFlow', '_readDevTrig', '_readZw',
      '_renderSbx', '_sbxAction', '_sbxDo', '_sbxIntro', '_sbxOn', '_sbxPick', '_sbxRec', '_sbxRewind', '_sbxStep',
      '_sbxTest', '_sbxTpl', '_sbxTplIf', '_sbxValOpts', '_sceneCfg', '_zwDevIds', '_zwFor'],
  },
  builders: {
    owns: ['_bld'],
    offers: ['_bldEdit', '_bldEntry', '_bldHas', '_bldLabel'],
  },
  explain: {
    owns: ['_tx'],
    offers: ['_txAnalyse', '_txClosed', '_txOpen', '_txStepsHtml', '_txSumHtml', '_txTrapsHtml'],
  },
  wizard: {
    owns: ['_tsw', '_twHeld'],
    offers: ['_twClosed', '_twCx', '_twCxRun', '_twFromHelper', '_twOpen', '_twRead'],
  },
  versions: {
    owns: ['_verPending', '_verUrlDone', '_verSnaps', '_verDelPlan', '_verCmp', '_verDn', '_verDnGen', '_verOnDrawn'],
    offers: ['_openVersions', '_renderVersions', '_renderVtabs', '_restoreFn', '_verCfg', '_verFromUrl', '_verList',
      '_verListAll', '_verMembers', '_verOK', '_verOnFollow', '_verRefresh', '_verSnapOf', '_verSnapshot', '_verWhen', '_vert'],
  },
  nodered: {
    owns: ['_nrCache', '_nrWait'],
    offers: ['_nodered', '_nrBack', '_nrNodes', '_nrSet', '_nrState', '_nrTheirs', '_openNodeRed'],
  },
  diagnostics: {
    owns: [],
    offers: ['_aboutModal', '_diagGo', '_diagModal'],
  },
  replace: {
    owns: ['_rep'],
    offers: ['_repOpen'],
  },
  snaps: {
    owns: ['_snr', '_snres'],
    offers: ['_resultOpen', '_snapWhen'],
  },
  tune: {
    owns: ['_tune'],
    offers: ['_canTune', '_openFnTune', '_openTune', '_tuneDraw', '_tuneHolds', '_tunePins', '_tunePresetCancel',
      '_tunePresetOk', '_tuneRefresh', '_tuneUnsaved'],
  },
  health: {
    owns: ['_hh', '_hhSum', '_hhSumBusy', '_hhTrueKept', '_hhTrueBusy'],
    offers: ['_hhPrime', '_hhRunLine', '_hhRunOf', '_hhStale', '_hhSummary', '_hhTruePrime', '_hhTrueProbHtml',
      '_hhTrueTheirs'],
  },
  cause: {
    owns: ['_cz'],
    offers: ['_causeGo', '_openCause'],
  },
  sections: {
    owns: ['_secView'],
    offers: ['_secAsk', '_secBarHtml', '_secFoldedIds', '_secFrameHtml', '_secFrameShown', '_secFrames', '_secInto',
      '_secIsPort', '_secMark', '_secMerge', '_secMoreItems', '_secName', '_secRect', '_secReveal', '_secSize',
      '_secTrays', '_secViewKeys', '_secViewOn', '_secViewReset', '_secViewStore'],
  },
  labels: {
    owns: ['_lm'],
    offers: [],
  },
  home: {
    owns: ['_loose'],
    offers: [],
  },
  outline: {
    owns: ['_ol'],
    offers: ['_olApply', '_olFit', '_olKeyOn', '_olMark', '_olOn', '_olStates', '_olSwitch'],
  },
  timeline: {
    owns: [],
    offers: ['_tlBarHtml', '_tlGo', '_tlRowHtml'],
  },
  inspector: {
    owns: ['_insp', '_chkMore'],
    offers: ['_checksDraw', '_checksHtml', '_inspActs', '_inspAt', '_inspBarHtml', '_inspBarRefresh',
      '_inspFnBarHtml', '_inspFnRefresh', '_inspFocus', '_inspFollow', '_inspOn', '_inspShow', '_inspWidth',
      '_sheetDown'],
  },
};

// core: the board's shared state and its kernel (the store, the model, the canvas, the page). What the parts use of it
export const CORE = {
  offers: ['_addMenu', '_addMonitor', '_api', '_applyFocus', '_applyView', '_applyWhy', '_arrangeData', '_boxName', '_boxesNow', '_buttonEvent', '_canLabel', '_canLink', '_candOf', '_catGroups', '_categories', '_centerOn', '_checksOf', '_cleanLayouts', '_clearWorld', '_client', '_closeDrawer', '_closeMenu', '_closeModal', '_cluster', '_configChanged', '_countText', '_cxGo', '_delNow', '_describeTest', '_drawEdges', '_editItem', '_editOrOpen', '_ensureSelector', '_expText', '_fetchConfig', '_fieldHTML', '_fillTemplates', '_fit', '_fitK', '_fitLitbar', '_flt', '_flushSave', '_fmtState', '_fnCategories', '_fnConflicts', '_fnsOfKey', '_followRules', '_frameKeys', '_freeze', '_full', '_goOptions', '_goTo', '_haRunning', '_history', '_howDelete', '_identOf', '_impactFor', '_impactHtml', '_impactRead', '_impactWho', '_importGroup', '_isOn', '_itemId', '_keep', '_keepTest', '_known', '_layout', '_layoutMenu', '_layoutStep', '_leavePage', '_lensDraw', '_lensOf', '_linkKey', '_linkKinds', '_liveConfig', '_liveLayout', '_liveOf', '_loadRegistries', '_logicIds', '_lookedMissed', '_memRow', '_menu', '_menuAt', '_mkNode', '_mode', '_modeModal', '_moreInfo', '_nameClash', '_nameOf', '_noLabelWhy', '_nodeActs', '_nodeMoreItems', '_onDo', '_onNow', '_onOff', '_onRefDrop', '_open', '_openDrawer', '_openHeight', '_openItem', '_openTraces', '_openWidth', '_ownerCfg', '_pageDone', '_pageRefresh', '_pageSync', '_pageToBoard', '_place', '_placeUndo', '_prefill', '_promise', '_put', '_reachPrep', '_reached', '_readStoredConfig', '_rec', '_refreshStates', '_regNow', '_render', '_renderHeader', '_renderLegend', '_renderNodebar', '_renderRaw', '_resolveTargets', '_runFnDelete', '_runItemDelete', '_save', '_saveTool', '_saveView', '_scopeOf', '_scriptFields', '_select', '_selectFrame', '_setChecks', '_setEmpty', '_setFlt', '_setShow', '_sharedWhy', '_showBox', '_showPage', '_snap', '_snapFresh', '_snapFreshNote', '_stOf', '_stateHints', '_status', '_stepText', '_suggestName', '_syncTools', '_tagOf', '_targetEntities', '_toast', '_undo', '_undoThis', '_usesRead', '_valsOf', '_viewFor', '_visEdges', '_visibleKeys', '_ws', '_yamlWarn'],
};

// The services core wires up in _init (and _rec): made there and nowhere else, handed what they need, knowing
// nothing of the board's class or of each other. MAKES is the one default a service has of its own.
export const SERVICES = ['Clock', 'Link', 'Store', 'Writer', 'Recorder', 'BoardSync', 'HomeSnapshots', 'Drawer', 'EditorWatch', 'Offload', 'JobCache'];
export const MAKES = { link: ['Clock'] };
// import cycles the library has and may keep (each sorted); a new one fails the static test
export const CYCLES = [['setting', 'tune']];

// <generated by scripts/gen_registry.js: do not edit by hand>
export const USES = {
  arrows: {
    core: ['_applyFocus', '_applyWhy', '_boxName', '_buttonEvent', '_canLink', '_closeMenu', '_closeModal',
      '_configChanged', '_cxGo', '_drawEdges', '_fieldHTML', '_flt', '_full', '_known', '_linkKey', '_linkKinds',
      '_openItem', '_openWidth', '_ownerCfg', '_put', '_save', '_scriptFields', '_selectFrame', '_setShow',
      '_stateHints', '_toast', '_undo', '_ws', '_yamlWarn'],
    nodered: ['_nrSet', '_openNodeRed'],
    tools: ['_mountFields'],
  },
  builders: {
    core: ['_applyWhy', '_boxName', '_closeMenu', '_closeModal', '_ensureSelector', '_fetchConfig', '_full',
      '_itemId', '_keep', '_layout', '_menu', '_menuAt', '_openItem', '_readStoredConfig', '_rec', '_save', '_toast',
      '_undo'],
    functions: ['_label'],
    list: ['_fnName'],
    sandbox: ['_openSandbox', '_sbxOn', '_sbxStep'],
    wizard: ['_twFromHelper'],
  },
  cause: {
    core: ['_applyFocus', '_boxName', '_fitLitbar', '_fmtState', '_frameKeys', '_itemId', '_mkNode', '_nameOf',
      '_openDrawer', '_put', '_ws'],
    debug: ['_openDebug'],
    list: ['_findGo', '_fnName'],
    sandbox: ['_clearLit', '_lightSteps', '_litBar'],
    timeline: ['_tlBarHtml', '_tlGo', '_tlRowHtml'],
  },
  core: {
    arrows: ['_arwDone', '_clearEdgeSel', '_edgeHover', '_edgeHoverEnd', '_edgeTitle', '_endLink', '_linkDialog',
      '_linkMove', '_startLink', '_ttPointerMove', '_ttPointerOut'],
    builders: ['_bldEdit', '_bldHas'],
    debug: ['_dbgFollow', '_dbgOnly', '_dbgResume', '_dbgStates', '_dbgStop', '_loadRuns', '_openDebug'],
    diagnostics: ['_aboutModal', '_diagGo', '_diagModal'],
    explain: ['_txClosed'],
    functions: ['_captureMatch', '_captured', '_deleteGo', '_deleteItemDialog', '_deleteItems', '_dropCategories',
      '_endCapture', '_isWatched', '_label', '_labelCount', '_labelStep', '_resumeCapture', '_rewatch', '_saveFn',
      '_takeOff', '_unlabel'],
    health: ['_hhTrueTheirs'],
    inspector: ['_checksDraw', '_inspActs', '_inspBarRefresh', '_inspFnRefresh', '_inspFocus', '_inspFollow',
      '_inspOn', '_inspShow', '_inspWidth', '_sheetDown'],
    list: ['_findClear', '_fnName', '_renderList'],
    manager: ['_pickIcon'],
    nodered: ['_nodered', '_nrBack', '_nrNodes', '_nrState', '_nrTheirs', '_openNodeRed'],
    outline: ['_olApply', '_olFit', '_olKeyOn', '_olMark', '_olOn', '_olStates', '_olSwitch'],
    problems: ['_applyCheckProblems', '_checkCompact', '_checkName', '_checksSoon', '_clearCheckRes', '_noteProblems',
      '_openProblems', '_probChip', '_probCtx', '_probSig', '_probTitle', '_renderChecks', '_scanProblems',
      '_splitProbs'],
    sandbox: ['_clearLit', '_flowArea', '_openSandbox', '_paintFlow', '_readDevTrig', '_readZw', '_sbxAction',
      '_sbxIntro', '_sbxOn', '_sbxPick', '_sbxValOpts'],
    sections: ['_secAsk', '_secBarHtml', '_secFoldedIds', '_secFrameHtml', '_secFrameShown', '_secFrames', '_secInto',
      '_secIsPort', '_secMark', '_secMerge', '_secMoreItems', '_secName', '_secRect', '_secReveal', '_secSize',
      '_secTrays', '_secViewKeys', '_secViewOn', '_secViewReset', '_secViewStore'],
    tools: ['_canTest', '_condTitle', '_renderMons', '_renderWhy', '_startMonitors', '_stopMonitors', '_stopWatches',
      '_testConds', '_testCondsSoon', '_testDialog', '_toolHTML', '_toolNodes', '_watchDrawer', '_watchModal',
      '_watching'],
    tune: ['_canTune', '_openTune', '_tuneDraw', '_tuneHolds', '_tunePresetCancel', '_tunePresetOk', '_tuneRefresh'],
    versions: ['_openVersions', '_renderVersions', '_renderVtabs', '_verCfg', '_verFromUrl', '_verListAll',
      '_verMembers', '_verOK', '_verOnFollow', '_verRefresh', '_verSnapOf', '_vert'],
    wizard: ['_twClosed'],
  },
  debug: {
    cause: ['_openCause'],
    core: ['_boxName', '_fitLitbar', '_fmtState', '_itemId', '_lensDraw', '_nameOf', '_put', '_refreshStates',
      '_save', '_toast', '_ws'],
    inspector: ['_inspAt', '_inspBarHtml', '_inspBarRefresh', '_inspWidth'],
    list: ['_fnName'],
    sandbox: ['_clearLit', '_flowGo', '_flowPlay', '_lightSteps', '_openLitTrace', '_sbxRewind'],
    timeline: ['_tlBarHtml', '_tlRowHtml'],
    tools: ['_monitorDlg', '_renderWhy', '_testsSince'],
  },
  diagnostics: {
    core: ['_closeModal', '_full', '_promise', '_toast', '_ws'],
    list: ['_fnName'],
    versions: ['_verList', '_verSnapshot', '_verWhen'],
  },
  explain: {
    core: ['_closeMenu', '_closeModal', '_ensureSelector', '_fetchConfig', '_full', '_nameOf', '_put', '_renderRaw',
      '_toast', '_ws'],
    sandbox: ['_sbxTplIf'],
    wizard: ['_twCx', '_twCxRun', '_twFromHelper', '_twOpen', '_twRead'],
  },
  functions: {
    core: ['_addMenu', '_api', '_categories', '_clearWorld', '_closeMenu', '_closeModal', '_delNow',
      '_ensureSelector', '_fnCategories', '_full', '_goOptions', '_history', '_howDelete', '_impactFor',
      '_impactHtml', '_impactRead', '_impactWho', '_keep', '_layout', '_layoutMenu', '_leavePage', '_loadRegistries',
      '_menu', '_menuAt', '_mode', '_modeModal', '_nameClash', '_nameOf', '_noLabelWhy', '_open', '_openDrawer',
      '_pageSync', '_rec', '_renderHeader', '_runFnDelete', '_runItemDelete', '_save', '_scopeOf', '_setEmpty',
      '_sharedWhy', '_snapFresh', '_snapFreshNote', '_tagOf', '_toast', '_undo', '_ws'],
    list: ['_fnName', '_renderList'],
  },
  health: {
    core: ['_checksOf', '_client', '_closeModal', '_fnsOfKey', '_goTo', '_itemId', '_liveConfig', '_logicIds',
      '_lookedMissed', '_menu', '_mkNode', '_moreInfo', '_nameOf', '_open', '_openItem', '_openTraces',
      '_pageRefresh', '_pageToBoard', '_put', '_reached', '_save', '_showPage', '_toast', '_usesRead', '_ws'],
    explain: ['_txOpen'],
    list: ['_findGo', '_fnName', '_renderList'],
    problems: ['_conflictText', '_openProblems', '_probCtx', '_probText', '_runChecks'],
    snaps: ['_snapWhen'],
  },
  home: {
    core: ['_canLabel', '_checksOf', '_closeMenu', '_countText', '_fnsOfKey', '_liveConfig', '_loadRegistries',
      '_logicIds', '_menu', '_nameOf', '_onOff', '_open', '_pageRefresh', '_put', '_tagOf', '_toast', '_undo'],
    functions: ['_labelMany'],
    health: ['_hhPrime', '_hhRunLine', '_hhRunOf', '_hhStale', '_hhSummary'],
    list: ['_fnName', '_renderList'],
    manager: ['_openManager', '_scanRoles'],
    problems: ['_probCount'],
  },
  inspector: {
    core: ['_boxName', '_checksOf', '_closeDrawer', '_closeMenu', '_expText', '_fetchConfig', '_fitLitbar', '_lensOf',
      '_menu', '_nodeActs', '_nodeMoreItems', '_put', '_showBox', '_status'],
    debug: ['_dbgOnly', '_openDebug'],
    list: ['_fnName'],
    outline: ['_olFit', '_olOn'],
    problems: ['_checkResOf', '_chkStepText', '_openProblems', '_probTitle', '_runChecks'],
    sandbox: ['_sbxOn'],
    tools: ['_openImpact'],
    tune: ['_canTune', '_openFnTune', '_openTune', '_tuneHolds', '_tunePins', '_tuneUnsaved'],
  },
  labels: {
    core: ['_boxName', '_closeMenu', '_closeModal', '_ensureSelector', '_goTo', '_keep', '_loadRegistries', '_menu',
      '_nameOf', '_open', '_put', '_rec', '_save', '_showPage', '_snapFresh', '_snapFreshNote', '_toast', '_undo',
      '_usesRead', '_ws'],
    functions: ['_takeOff'],
    list: ['_renderList'],
  },
  list: {
    core: ['_centerOn', '_closeDrawer', '_closeMenu', '_closeModal', '_countText', '_full', '_loadRegistries',
      '_menu', '_open', '_pageRefresh', '_pageToBoard', '_put', '_save', '_select', '_showPage', '_toast', '_undo'],
    functions: ['_deleteFnDialog', '_fnModal', '_hideFunction', '_labelMany'],
    health: ['_hhStale'],
    inspector: ['_inspFollow'],
    manager: ['_leftAddMenu', '_leftNew', '_leftTo', '_pickIndex'],
    problems: ['_probBadge', '_probCount'],
    versions: ['_restoreFn'],
  },
  manager: {
    core: ['_arrangeData', '_canLabel', '_candOf', '_catGroups', '_closeMenu', '_cluster', '_countText',
      '_fetchConfig', '_importGroup', '_keep', '_known', '_loadRegistries', '_logicIds', '_memRow', '_menu',
      '_nameOf', '_open', '_pageToBoard', '_rec', '_resolveTargets', '_save', '_scopeOf', '_showPage', '_suggestName',
      '_tagOf', '_targetEntities', '_toast', '_undo'],
    functions: ['_labelMany', '_takeOff'],
    list: ['_fnName', '_renderList'],
    nodered: ['_nodered'],
  },
  nodered: {
    core: ['_client', '_known', '_open', '_openDrawer', '_renderLegend', '_save', '_toast', '_ws'],
  },
  outline: {
    core: ['_editOrOpen', '_mode', '_openWidth', '_put', '_renderNodebar', '_save', '_select', '_showBox', '_stOf',
      '_status', '_tagOf', '_visEdges', '_visibleKeys'],
    inspector: ['_inspFocus', '_inspFollow'],
    problems: ['_probTitle'],
  },
  problems: {
    core: ['_applyView', '_boxName', '_centerOn', '_checksOf', '_closeDrawer', '_closeModal', '_drawEdges',
      '_expText', '_fetchConfig', '_fit', '_fitLitbar', '_fmtState', '_fnConflicts', '_followRules', '_haRunning',
      '_isOn', '_keep', '_known', '_layout', '_liveLayout', '_menu', '_nameOf', '_openItem', '_placeUndo', '_put',
      '_reachPrep', '_reached', '_rec', '_render', '_renderHeader', '_renderLegend', '_save', '_select', '_setChecks',
      '_toast', '_undo', '_viewFor'],
    health: ['_hhTruePrime', '_hhTrueProbHtml'],
    inspector: ['_checksDraw', '_checksHtml', '_inspFnBarHtml', '_inspFnRefresh', '_inspWidth'],
    list: ['_fnName', '_renderList'],
    outline: ['_olApply'],
    sandbox: ['_devIdsIn', '_devOfEnt', '_devTrigs', '_entOfReg', '_openSandbox', '_renderSbx', '_sbxDo', '_sbxOn',
      '_sbxRec', '_sbxTpl', '_sceneCfg', '_zwDevIds', '_zwFor'],
  },
  replace: {
    core: ['_api', '_checksOf', '_closeMenu', '_closeModal', '_ensureSelector', '_fetchConfig', '_full', '_keep',
      '_known', '_liveLayout', '_loadRegistries', '_logicIds', '_nameOf', '_open', '_pageToBoard', '_put', '_rec',
      '_save', '_setChecks', '_showPage', '_snapFresh', '_snapFreshNote', '_toast', '_undoThis', '_ws'],
    functions: ['_label'],
    list: ['_fnName'],
    nodered: ['_nodered', '_nrState'],
    problems: ['_clearCheckRes', '_scanProblems'],
  },
  sandbox: {
    core: ['_api', '_applyFocus', '_applyView', '_boxName', '_centerOn', '_checksOf', '_closeModal', '_drawEdges',
      '_fetchConfig', '_fitK', '_fitLitbar', '_fmtState', '_followRules', '_frameKeys', '_known', '_layout',
      '_openDrawer', '_openHeight', '_openWidth', '_put', '_refreshStates', '_renderLegend', '_renderNodebar',
      '_renderRaw', '_save', '_saveView', '_stateHints', '_stepText', '_toast', '_visEdges', '_visibleKeys', '_ws'],
    list: ['_fnName'],
    problems: ['_checkStart', '_chkStepText', '_probDismiss', '_renderChecks', '_runChecks'],
    timeline: ['_tlBarHtml', '_tlRowHtml'],
    tools: ['_testCondsSoon'],
    tune: ['_openFnTune'],
    versions: ['_vert'],
  },
  sections: {
    core: ['_applyView', '_boxName', '_boxesNow', '_centerOn', '_closeMenu', '_fit', '_flt', '_freeze', '_layout',
      '_layoutStep', '_place', '_put', '_render', '_save', '_scopeOf', '_select', '_selectFrame', '_snap', '_toast',
      '_visibleKeys'],
    list: ['_fnName'],
  },
  snaps: {
    core: ['_api', '_boxName', '_cleanLayouts', '_flushSave', '_full', '_open', '_put', '_regNow', '_save',
      '_setChecks', '_showPage', '_toast', '_ws'],
    list: ['_renderList'],
  },
  timeline: {
    cause: ['_causeGo'],
    debug: ['_dbgStep'],
    sandbox: ['_flowStep'],
  },
  tools: {
    arrows: ['_linkPreview'],
    core: ['_addMonitor', '_api', '_boxName', '_buttonEvent', '_closeModal', '_describeTest', '_drawEdges',
      '_ensureSelector', '_fetchConfig', '_fieldHTML', '_fillTemplates', '_fitLitbar', '_full', '_goTo', '_itemId',
      '_keepTest', '_layout', '_layoutStep', '_lookedMissed', '_mkNode', '_nameOf', '_openItem', '_place', '_prefill',
      '_put', '_refreshStates', '_render', '_renderNodebar', '_save', '_saveTool', '_scriptFields', '_snap',
      '_stateHints', '_syncTools', '_tagOf', '_toast', '_usesRead', '_valsOf', '_ws'],
    debug: ['_dbgNote', '_openDebug', '_showRun'],
    inspector: ['_inspAt', '_inspBarHtml'],
    list: ['_findGo', '_fnName'],
    sandbox: ['_openSandbox', '_sbxOn', '_sbxTest'],
  },
  tune: {
    core: ['_applyWhy', '_boxName', '_closeDrawer', '_closeMenu', '_configChanged', '_editItem', '_ensureSelector',
      '_fetchConfig', '_fitLitbar', '_flt', '_full', '_impactFor', '_impactRead', '_impactWho', '_itemId', '_keep',
      '_layout', '_layoutStep', '_menu', '_openItem', '_put', '_readStoredConfig', '_rec', '_save', '_setFlt',
      '_snap', '_toast', '_undo', '_ws'],
    explain: ['_txOpen'],
    functions: ['_deleteItemDialog', '_label'],
    inspector: ['_inspAt', '_inspBarHtml', '_inspFnBarHtml'],
    list: ['_fnName'],
    replace: ['_repOpen'],
    sandbox: ['_openSandbox'],
    sections: ['_secFrames'],
  },
  versions: {
    core: ['_api', '_boxName', '_client', '_closeDrawer', '_closeMenu', '_closeModal', '_fitLitbar', '_full',
      '_howDelete', '_identOf', '_impactFor', '_impactRead', '_keep', '_layout', '_liveOf', '_loadRegistries',
      '_menu', '_nameOf', '_onDo', '_onNow', '_onRefDrop', '_open', '_put', '_rec', '_regNow', '_save', '_sharedWhy',
      '_snapFresh', '_snapFreshNote', '_tagOf', '_toast', '_ws', '_yamlWarn'],
    functions: ['_deleteItems', '_label', '_takeOff'],
    inspector: ['_inspBarRefresh'],
    list: ['_fnName', '_renderList'],
    sandbox: ['_clearLit', '_openSandbox', '_sbxIntro', '_sbxOn'],
    snaps: ['_resultOpen'],
  },
  wizard: {
    builders: ['_bldEntry', '_bldLabel'],
    core: ['_api', '_closeDrawer', '_closeMenu', '_closeModal', '_ensureSelector', '_fetchConfig', '_full', '_keep',
      '_layout', '_nameOf', '_pageDone', '_pageToBoard', '_put', '_rec', '_regNow', '_renderRaw', '_save',
      '_showPage', '_toast', '_undo', '_ws'],
    explain: ['_txAnalyse', '_txOpen', '_txStepsHtml', '_txSumHtml', '_txTrapsHtml'],
    list: ['_fnName'],
    sandbox: ['_openSandbox'],
  },
};
export const LIBS = {
  'attrs': [],
  'boardsync': ['clean', 'sandbox'],
  'builders': ['constants', 'i18n'],
  'bundles': [],
  'cause': ['wiring'],
  'change': ['constants'],
  'clean': ['builders', 'constants', 'i18n', 'sandbox', 'tpl/blocks', 'tpl/helper', 'tune'],
  'clock': [],
  'connectors': ['constants'],
  'constants': ['i18n'],
  'draw': [],
  'drawer': ['constants'],
  'frames': [],
  'geometry': ['constants', 'i18n'],
  'health': ['attrs', 'constants', 'states'],
  'home': ['i18n'],
  'homesnap': ['link', 'writer'],
  'i18n': [],
  'identity': [],
  'impact': [],
  'index': ['attrs', 'boardsync', 'builders', 'bundles', 'cause', 'change', 'clean', 'clock', 'connectors',
    'constants', 'draw', 'drawer', 'frames', 'geometry', 'health', 'home', 'homesnap', 'i18n', 'identity', 'impact',
    'inspector', 'kit', 'labels', 'laywork', 'link', 'loose', 'offload', 'outline', 'recorder', 'replace', 'restore',
    'router', 'runtime', 'sandbox', 'sections', 'setting', 'snapshot_yaml', 'states', 'steps', 'store', 'styles',
    'timeline', 'tpl/blocks', 'tpl/catalog', 'tpl/explain', 'tpl/fields', 'tpl/helper', 'tpl/lint', 'tpl/probe',
    'tpl/words', 'tpltrue', 'tune', 'uses', 'ver_diff', 'wiring', 'writer'],
  'inspector': [],
  'kit': ['constants', 'i18n'],
  'labels': ['constants'],
  'laywork': ['geometry', 'wiring'],
  'layworker': ['laywork'],
  'link': ['clock'],
  'loose': [],
  'offload': [],
  'outline': [],
  'recorder': ['constants', 'link', 'writer'],
  'registry': [],
  'replace': ['constants'],
  'restore': ['constants', 'identity', 'link'],
  'router': [],
  'runtime': [],
  'sandbox': ['builders', 'constants', 'i18n'],
  'sections': ['constants', 'frames'],
  'setting': ['tune'],
  'snapshot_yaml': ['health', 'i18n', 'wiring'],
  'states': [],
  'steps': ['constants', 'tune'],
  'store': [],
  'styles': [],
  'timeline': ['wiring'],
  'tpl/blocks': [],
  'tpl/catalog': [],
  'tpl/explain': ['i18n', 'tpl/catalog', 'tpl/words'],
  'tpl/fields': ['i18n'],
  'tpl/helper': [],
  'tpl/lint': ['i18n', 'tpl/catalog'],
  'tpl/probe': ['tpl/explain'],
  'tpl/words': [],
  'tpltrue': [],
  'tune': ['constants', 'i18n', 'setting'],
  'uses': ['constants'],
  'ver_diff': ['constants', 'i18n'],
  'wiring': ['constants', 'geometry', 'i18n'],
  'writer': [],
};
// </generated>
