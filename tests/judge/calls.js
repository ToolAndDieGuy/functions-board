// What the page asked of Home Assistant, by what it does there. A command counts as a write unless it is known to read: one
// nobody has classified is flagged, never let through. units.js holds the integration's own commands to these two lists.
const READS = new Set([
  ...['get', 'subscribe', 'checks', 'sources', 'versions', 'version_get', 'version_now', 'version_plan', 'version_check', 'bench', 'snapshots', 'snapshot_get', 'snapshot_current', 'snapshot_plan', 'snapshot_check', 'kept', 'kept_get', 'parked', 'pause_state', 'fn_onoff_check', 'fn_merge_plan', 'fn_merge_check', 'aside', 'log', 'log_change', 'activity', 'early', 'past_events', 'nodered', 'template_parse', 'template_env', 'template_watch', 'zwave_values', 'diagnostics'].map((x) => 'functions_board/' + x),
  'get_states', 'get_config', 'get_services', 'get_panels', 'subscribe_events', 'subscribe_entities', 'subscribe_trigger', 'unsubscribe_events', 'render_template', 'test_condition', 'validate_config', 'extract_from_target', 'supported_features', 'ping',
  'automation/config', 'script/config', 'trace/list', 'trace/get', 'trace/contexts', 'search/related', 'manifest/list', 'manifest/get', 'blueprint/list', 'blueprint/substitute', 'template/start_preview',
  'history/history_during_period', 'history/stream', 'logbook/get_events', 'logbook/event_stream', 'logbook/get_action_calls', 'recorder/info', 'recorder/statistics_during_period', 'recorder/list_statistic_ids', 'recorder/get_statistics_metadata',
  ...['area', 'category', 'device', 'entity', 'floor', 'label'].map((x) => `config/${x}_registry/list`), 'config/entity_registry/get', 'config/entity_registry/get_entries', 'config/entity_registry/list_for_display', 'config/auth/list', 'config_entries/get',
  'frontend/get_user_data', 'frontend/subscribe_user_data', 'frontend/get_translations', 'frontend/get_icons', 'frontend/get_themes', 'lovelace/config', 'lovelace/dashboards/list', 'device_automation/trigger/list', 'device_automation/trigger/capabilities', 'mqtt/subscribe', 'mqtt/device/debug_info',
]);
// the integration's own that change something: here so that units.js can tell one that is new from one that is known
const WRITES = new Set(['set', 'change', 'check_results', 'set_checks', 'set_functions', 'set_layout', 'version_save', 'version_overwrite', 'version_edit', 'version_delete', 'version_settings', 'version_apply', 'snapshot_take', 'snapshot_apply', 'snapshot_delete', 'snapshot_settings', 'item_delete', 'kept_drop', 'kept_restore', 'parked_back', 'parked_delete', 'fn_onoff', 'fn_onoff_back', 'fn_merge', 'fn_merge_back', 'set_aside', 'log_keep', 'log_remake', 'nodered_keep', 'template_watch_marks', 'template_watch_dismiss', 'yaml_copy'].map((x) => 'functions_board/' + x));

// (a template read by the REST API is a POST; everything else that isn't a GET changes something. `more`: a build's own new
// commands that only read, from its driver)
const isRead = (c, more = []) => (c.kind === 'ws' || c.kind === 'sub' ? READS.has(c.type) || more.includes(c.type) : c.kind === 'api' ? String(c.method).toUpperCase() === 'GET' || /^\/?(api\/)?template$/.test(c.path || '') : false);
const wrote = (calls, more) => calls.filter((c) => !isRead(c, more)).map((c) => (c.type ? c.type + (WRITES.has(c.type) || /\/(create|update|delete|remove|set_user_data)$|^(call_service|fire_event|execute_script)$/.test(c.type) ? '' : ' (nobody has said that this only reads: calls.js)') : `${c.method || c.domain} ${c.path || c.service}`));
module.exports = { READS, WRITES, isRead, wrote };
