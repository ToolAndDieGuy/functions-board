// The differential test's MQTT entities (0.11.3), for the corpus and the random scenarios.
// An MQTT entity: its discovery config, which the bench sets up by Home Assistant's own MQTT integration (what functions_board/sources hands over
// of a home's entity comes to the same: tests/backend/test_mqtt_sources.py), and the state it has before any message
// (a command topic for the kinds that must have one: nothing here tells them anything)
const COMMAND = ['switch', 'lock', 'select', 'number', 'light'];
const mq = (id, cfg) => ({ [id]: { config: Object.assign(COMMAND.includes(id.split('.')[0]) ? { command_topic: cfg.state_topic + '/set' } : {}, cfg), state: cfg.availability_topic || cfg.availability || cfg.expire_after ? 'unavailable' : 'unknown' } });

module.exports = { mq };
