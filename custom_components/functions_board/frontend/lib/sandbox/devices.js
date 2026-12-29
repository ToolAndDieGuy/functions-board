// The sandbox: Home Assistant's per-entity triggers (their table is written by scripts/gen_sandbox_triggers.py), device
import { canonJSON } from '../builders.js';
import { EXACT_RE, SBX_PRESS, toList } from '../constants.js';
import { sbxPyEq } from './values.js';

// triggers, conditions and actions as the state ones they stand for, presses, Z-Wave values, sentences to Assist.
// Home Assistant's per-entity triggers (light.turned_on, door.opened, ...), from its own trigger classes:
// scripts/gen_sandbox_triggers.py writes this table
export const SBX_ETRIG = /* SBX_ETRIG:start */{"air_quality.co2_changed":{"d":{"sensor":{"dc":["carbon_dioxide"]}},"k":"num_changed","vu":"ppm"},"air_quality.co2_crossed_threshold":{"d":{"sensor":{"dc":["carbon_dioxide"]}},"k":"num_crossed","vu":"ppm"},"air_quality.co_changed":{"d":{"sensor":{"dc":["carbon_monoxide"]}},"k":"num_changed","u":{"mg/m\u00b3":[["/",1164409.225500478],["*",1164409225.500478]],"ppb":[["/",1000000000.0],["*",1164409225.500478]],"ppm":[["/",1000000.0],["*",1164409225.500478]],"\u03bcg/m\u00b3":[]}},"air_quality.co_cleared":{"d":{"binary_sensor":{"dc":["carbon_monoxide"]}},"k":"target","to":["off"]},"air_quality.co_crossed_threshold":{"d":{"sensor":{"dc":["carbon_monoxide"]}},"k":"num_crossed","u":{"mg/m\u00b3":[["/",1164409.225500478],["*",1164409225.500478]],"ppb":[["/",1000000000.0],["*",1164409225.500478]],"ppm":[["/",1000000.0],["*",1164409225.500478]],"\u03bcg/m\u00b3":[]}},"air_quality.co_detected":{"d":{"binary_sensor":{"dc":["carbon_monoxide"]}},"k":"target","to":["on"]},"air_quality.gas_cleared":{"d":{"binary_sensor":{"dc":["gas"]}},"k":"target","to":["off"]},"air_quality.gas_detected":{"d":{"binary_sensor":{"dc":["gas"]}},"k":"target","to":["on"]},"air_quality.n2o_changed":{"d":{"sensor":{"dc":["nitrous_oxide"]}},"k":"num_changed","vu":"\u03bcg/m\u00b3"},"air_quality.n2o_crossed_threshold":{"d":{"sensor":{"dc":["nitrous_oxide"]}},"k":"num_crossed","vu":"\u03bcg/m\u00b3"},"air_quality.no2_changed":{"d":{"sensor":{"dc":["nitrogen_dioxide"]}},"k":"num_changed","u":{"ppb":[["/",1000000000.0],["*",1912503699.5273914]],"ppm":[["/",1000000.0],["*",1912503699.5273914]],"\u03bcg/m\u00b3":[]}},"air_quality.no2_crossed_threshold":{"d":{"sensor":{"dc":["nitrogen_dioxide"]}},"k":"num_crossed","u":{"ppb":[["/",1000000000.0],["*",1912503699.5273914]],"ppm":[["/",1000000.0],["*",1912503699.5273914]],"\u03bcg/m\u00b3":[]}},"air_quality.no_changed":{"d":{"sensor":{"dc":["nitrogen_monoxide"]}},"k":"num_changed","u":{"ppb":[["/",1000000000.0],["*",1247389491.6561904]],"\u03bcg/m\u00b3":[]}},"air_quality.no_crossed_threshold":{"d":{"sensor":{"dc":["nitrogen_monoxide"]}},"k":"num_crossed","u":{"ppb":[["/",1000000000.0],["*",1247389491.6561904]],"\u03bcg/m\u00b3":[]}},"air_quality.ozone_changed":{"d":{"sensor":{"dc":["ozone"]}},"k":"num_changed","u":{"ppb":[["/",1000000000.0],["*",1995417451.7680452]],"ppm":[["/",1000000.0],["*",1995417451.7680452]],"\u03bcg/m\u00b3":[]}},"air_quality.ozone_crossed_threshold":{"d":{"sensor":{"dc":["ozone"]}},"k":"num_crossed","u":{"ppb":[["/",1000000000.0],["*",1995417451.7680452]],"ppm":[["/",1000000.0],["*",1995417451.7680452]],"\u03bcg/m\u00b3":[]}},"air_quality.pm10_changed":{"d":{"sensor":{"dc":["pm10"]}},"k":"num_changed","vu":"\u03bcg/m\u00b3"},"air_quality.pm10_crossed_threshold":{"d":{"sensor":{"dc":["pm10"]}},"k":"num_crossed","vu":"\u03bcg/m\u00b3"},"air_quality.pm1_changed":{"d":{"sensor":{"dc":["pm1"]}},"k":"num_changed","vu":"\u03bcg/m\u00b3"},"air_quality.pm1_crossed_threshold":{"d":{"sensor":{"dc":["pm1"]}},"k":"num_crossed","vu":"\u03bcg/m\u00b3"},"air_quality.pm25_changed":{"d":{"sensor":{"dc":["pm25"]}},"k":"num_changed","vu":"\u03bcg/m\u00b3"},"air_quality.pm25_crossed_threshold":{"d":{"sensor":{"dc":["pm25"]}},"k":"num_crossed","vu":"\u03bcg/m\u00b3"},"air_quality.pm4_changed":{"d":{"sensor":{"dc":["pm4"]}},"k":"num_changed","vu":"\u03bcg/m\u00b3"},"air_quality.pm4_crossed_threshold":{"d":{"sensor":{"dc":["pm4"]}},"k":"num_crossed","vu":"\u03bcg/m\u00b3"},"air_quality.radon_changed":{"d":{"sensor":{"dc":["radon"]}},"k":"num_changed","u":{"Bq/m\u00b3":[],"pCi/L":[["/",0.02702702702702703]]}},"air_quality.radon_crossed_threshold":{"d":{"sensor":{"dc":["radon"]}},"k":"num_crossed","u":{"Bq/m\u00b3":[],"pCi/L":[["/",0.02702702702702703]]}},"air_quality.smoke_cleared":{"d":{"binary_sensor":{"dc":["smoke"]}},"k":"target","to":["off"]},"air_quality.smoke_detected":{"d":{"binary_sensor":{"dc":["smoke"]}},"k":"target","to":["on"]},"air_quality.so2_changed":{"d":{"sensor":{"dc":["sulphur_dioxide"]}},"k":"num_changed","u":{"ppb":[["/",1000000000.0],["*",2663300301.3535743]],"\u03bcg/m\u00b3":[]}},"air_quality.so2_crossed_threshold":{"d":{"sensor":{"dc":["sulphur_dioxide"]}},"k":"num_crossed","u":{"ppb":[["/",1000000000.0],["*",2663300301.3535743]],"\u03bcg/m\u00b3":[]}},"air_quality.voc_changed":{"d":{"sensor":{"dc":["volatile_organic_compounds"]}},"k":"num_changed","u":{"g/m\u00b3":[["*",1000000.0]],"mg/m\u00b3":[["/",1000.0],["*",1000000.0]],"\u03bcg/m\u00b3":[]}},"air_quality.voc_crossed_threshold":{"d":{"sensor":{"dc":["volatile_organic_compounds"]}},"k":"num_crossed","u":{"g/m\u00b3":[["*",1000000.0]],"mg/m\u00b3":[["/",1000.0],["*",1000000.0]],"\u03bcg/m\u00b3":[]}},"air_quality.voc_ratio_changed":{"d":{"sensor":{"dc":["volatile_organic_compounds_parts"]}},"k":"num_changed","u":{"%":[["/",100.0],["*",1000000000.0]],"ppb":[],"ppm":[["/",1000000.0],["*",1000000000.0]]}},"air_quality.voc_ratio_crossed_threshold":{"d":{"sensor":{"dc":["volatile_organic_compounds_parts"]}},"k":"num_crossed","u":{"%":[["/",100.0],["*",1000000000.0]],"ppb":[],"ppm":[["/",1000000.0],["*",1000000000.0]]}},"alarm_control_panel.armed":{"d":{"alarm_control_panel":{}},"from":["arming","disarmed","disarming","pending","triggered"],"k":"transition","to":["armed_away","armed_custom_bypass","armed_home","armed_night","armed_vacation"]},"alarm_control_panel.armed_away":{"d":{"alarm_control_panel":{}},"k":"target","to":["armed_away"]},"alarm_control_panel.armed_home":{"d":{"alarm_control_panel":{}},"k":"target","to":["armed_home"]},"alarm_control_panel.armed_night":{"d":{"alarm_control_panel":{}},"k":"target","to":["armed_night"]},"alarm_control_panel.armed_vacation":{"d":{"alarm_control_panel":{}},"k":"target","to":["armed_vacation"]},"alarm_control_panel.disarmed":{"d":{"alarm_control_panel":{}},"k":"target","to":["disarmed"]},"alarm_control_panel.triggered":{"d":{"alarm_control_panel":{}},"k":"target","to":["triggered"]},"assist_satellite.idle":{"d":{"assist_satellite":{}},"k":"target","to":["idle"]},"assist_satellite.listening":{"d":{"assist_satellite":{}},"k":"target","to":["listening"]},"assist_satellite.processing":{"d":{"assist_satellite":{}},"k":"target","to":["processing"]},"assist_satellite.responding":{"d":{"assist_satellite":{}},"k":"target","to":["responding"]},"battery.became_low":{"d":{"binary_sensor":{"dc":["battery"]}},"k":"target","to":["on"]},"battery.level_changed":{"d":{"sensor":{"dc":["battery"]}},"k":"num_changed","vu":"%"},"battery.level_crossed_threshold":{"d":{"sensor":{"dc":["battery"]}},"k":"num_crossed","vu":"%"},"battery.no_longer_low":{"d":{"binary_sensor":{"dc":["battery"]}},"k":"target","to":["off"]},"battery.started_charging":{"d":{"binary_sensor":{"dc":["battery_charging"]}},"k":"target","to":["on"]},"battery.stopped_charging":{"d":{"binary_sensor":{"dc":["battery_charging"]}},"k":"target","to":["off"]},"button.held":{"d":{"event":{"dc":["button"]}},"k":"stateless"},"button.hold_ended":{"d":{"event":{"dc":["button"]}},"k":"stateless"},"button.pressed":{"d":{"button":{},"event":{"dc":["button"]},"input_button":{}},"k":"stateless"},"climate.hvac_mode_changed":{"d":{"climate":{}},"k":"target"},"climate.started_cooling":{"d":{"climate":{"attr":"hvac_action"}},"k":"target","to":["cooling"]},"climate.started_drying":{"d":{"climate":{"attr":"hvac_action"}},"k":"target","to":["drying"]},"climate.started_heating":{"d":{"climate":{"attr":"hvac_action"}},"k":"target","to":["heating"]},"climate.target_humidity_changed":{"d":{"climate":{"attr":"humidity"}},"full":true,"k":"num_changed","vu":"%"},"climate.target_humidity_crossed_threshold":{"d":{"climate":{"attr":"humidity"}},"full":true,"k":"num_crossed","vu":"%"},"climate.target_temperature_changed":{"d":{"climate":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_changed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"climate.target_temperature_crossed_threshold":{"d":{"climate":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_crossed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"climate.turned_off":{"d":{"climate":{}},"k":"target","to":["off"]},"climate.turned_on":{"d":{"climate":{}},"from":["off"],"k":"transition","to":["auto","cool","dry","fan_only","heat","heat_cool"]},"cover.awning_closed":{"d":{"cover":{"attr":"is_closed","dc":["awning"],"tv":true}},"k":"cover"},"cover.awning_opened":{"d":{"cover":{"attr":"is_closed","dc":["awning"],"tv":false}},"k":"cover"},"cover.blind_closed":{"d":{"cover":{"attr":"is_closed","dc":["blind"],"tv":true}},"k":"cover"},"cover.blind_opened":{"d":{"cover":{"attr":"is_closed","dc":["blind"],"tv":false}},"k":"cover"},"cover.curtain_closed":{"d":{"cover":{"attr":"is_closed","dc":["curtain"],"tv":true}},"k":"cover"},"cover.curtain_opened":{"d":{"cover":{"attr":"is_closed","dc":["curtain"],"tv":false}},"k":"cover"},"cover.shade_closed":{"d":{"cover":{"attr":"is_closed","dc":["shade"],"tv":true}},"k":"cover"},"cover.shade_opened":{"d":{"cover":{"attr":"is_closed","dc":["shade"],"tv":false}},"k":"cover"},"cover.shutter_closed":{"d":{"cover":{"attr":"is_closed","dc":["shutter"],"tv":true}},"k":"cover"},"cover.shutter_opened":{"d":{"cover":{"attr":"is_closed","dc":["shutter"],"tv":false}},"k":"cover"},"door.closed":{"d":{"binary_sensor":{"dc":["door"],"tv":"off"},"cover":{"attr":"is_closed","dc":["door"],"tv":true}},"k":"cover"},"door.opened":{"d":{"binary_sensor":{"dc":["door"],"tv":"on"},"cover":{"attr":"is_closed","dc":["door"],"tv":false}},"k":"cover"},"doorbell.rang":{"d":{"event":{"dc":["doorbell"]}},"k":"stateless"},"event.received":{"d":{"event":{}},"k":"stateless"},"fan.turned_off":{"d":{"fan":{}},"k":"target","to":["off"]},"fan.turned_on":{"d":{"fan":{}},"k":"target","to":["on"]},"garage_door.closed":{"d":{"binary_sensor":{"dc":["garage_door"],"tv":"off"},"cover":{"attr":"is_closed","dc":["garage"],"tv":true}},"k":"cover"},"garage_door.opened":{"d":{"binary_sensor":{"dc":["garage_door"],"tv":"on"},"cover":{"attr":"is_closed","dc":["garage"],"tv":false}},"k":"cover"},"gate.closed":{"d":{"cover":{"attr":"is_closed","dc":["gate"],"tv":true}},"k":"cover"},"gate.opened":{"d":{"cover":{"attr":"is_closed","dc":["gate"],"tv":false}},"k":"cover"},"humidifier.mode_changed":{"d":{"humidifier":{"attr":"mode"}},"k":"target"},"humidifier.started_drying":{"d":{"humidifier":{"attr":"action"}},"k":"target","to":["drying"]},"humidifier.started_humidifying":{"d":{"humidifier":{"attr":"action"}},"k":"target","to":["humidifying"]},"humidifier.turned_off":{"d":{"humidifier":{}},"k":"target","to":["off"]},"humidifier.turned_on":{"d":{"humidifier":{}},"k":"target","to":["on"]},"humidity.changed":{"d":{"climate":{"attr":"current_humidity"},"humidifier":{"attr":"current_humidity"},"sensor":{"dc":["humidity"]},"weather":{"attr":"humidity"}},"full":true,"k":"num_changed","vu":"%"},"humidity.crossed_threshold":{"d":{"climate":{"attr":"current_humidity"},"humidifier":{"attr":"current_humidity"},"sensor":{"dc":["humidity"]},"weather":{"attr":"humidity"}},"full":true,"k":"num_crossed","vu":"%"},"illuminance.changed":{"d":{"sensor":{"dc":["illuminance"]}},"k":"num_changed","vu":"lx"},"illuminance.cleared":{"d":{"binary_sensor":{"dc":["light"]}},"k":"target","to":["off"]},"illuminance.crossed_threshold":{"d":{"sensor":{"dc":["illuminance"]}},"k":"num_crossed","vu":"lx"},"illuminance.detected":{"d":{"binary_sensor":{"dc":["light"]}},"k":"target","to":["on"]},"lawn_mower.became_idle":{"d":{"lawn_mower":{}},"k":"target","to":["idle"]},"lawn_mower.errored":{"d":{"lawn_mower":{}},"k":"target","to":["error"]},"lawn_mower.paused_mowing":{"d":{"lawn_mower":{}},"k":"target","to":["paused"]},"lawn_mower.returned_to_dock":{"d":{"lawn_mower":{}},"k":"target","to":["docked"]},"lawn_mower.started_mowing":{"d":{"lawn_mower":{}},"k":"target","to":["mowing"]},"lawn_mower.started_returning":{"d":{"lawn_mower":{}},"k":"target","to":["returning"]},"light.brightness_changed":{"as":[["/",255.0],["*",100.0]],"d":{"light":{"attr":"brightness"}},"k":"num_changed","vu":"%"},"light.brightness_crossed_threshold":{"as":[["/",255.0],["*",100.0]],"d":{"light":{"attr":"brightness"}},"k":"num_crossed","vu":"%"},"light.turned_off":{"d":{"light":{}},"k":"target","to":["off"]},"light.turned_on":{"d":{"light":{}},"k":"target","to":["on"]},"lock.jammed":{"d":{"lock":{}},"k":"target","to":["jammed"]},"lock.locked":{"d":{"lock":{}},"k":"target","to":["locked"]},"lock.opened":{"d":{"lock":{}},"k":"target","to":["open"]},"lock.unlocked":{"d":{"lock":{}},"k":"target","to":["unlocked"]},"media_player.paused_playing":{"d":{"media_player":{}},"from":["buffering","playing"],"k":"transition","to":["paused"]},"media_player.started_playing":{"d":{"media_player":{}},"from":["idle","off","on","paused"],"k":"transition","to":["buffering","playing"]},"media_player.stopped_playing":{"d":{"media_player":{}},"from":["buffering","paused","playing"],"k":"transition","to":["idle","off","on"]},"media_player.turned_off":{"d":{"media_player":{}},"from":["buffering","idle","on","paused","playing"],"k":"transition","to":["off"]},"media_player.turned_on":{"d":{"media_player":{}},"from":["off"],"k":"transition","to":["buffering","idle","on","paused","playing"]},"media_player.volume_changed":{"as":[["*",100.0]],"d":{"media_player":{"attr":"volume_level"}},"full":true,"k":"num_changed","vu":"%"},"media_player.volume_crossed_threshold":{"as":[["*",100.0]],"d":{"media_player":{"attr":"volume_level"}},"full":true,"k":"num_crossed","vu":"%"},"moisture.changed":{"d":{"sensor":{"dc":["moisture"]}},"k":"num_changed","vu":"%"},"moisture.cleared":{"d":{"binary_sensor":{"dc":["moisture"]}},"k":"target","to":["off"]},"moisture.crossed_threshold":{"d":{"sensor":{"dc":["moisture"]}},"k":"num_crossed","vu":"%"},"moisture.detected":{"d":{"binary_sensor":{"dc":["moisture"]}},"k":"target","to":["on"]},"motion.cleared":{"d":{"binary_sensor":{"dc":["motion"]}},"k":"target","to":["off"]},"motion.detected":{"d":{"binary_sensor":{"dc":["motion"]}},"k":"target","to":["on"]},"occupancy.cleared":{"d":{"binary_sensor":{"dc":["occupancy"]}},"k":"target","to":["off"]},"occupancy.detected":{"d":{"binary_sensor":{"dc":["occupancy"]}},"k":"target","to":["on"]},"power.changed":{"d":{"sensor":{"dc":["power"]}},"k":"num_changed","u":{"BTU/h":[["/",3.4121416351330756]],"GW":[["/",1e-09]],"MW":[["/",1e-06]],"TW":[["/",1e-12]],"W":[],"kW":[["/",0.001]],"mW":[["/",1000.0]]}},"power.crossed_threshold":{"d":{"sensor":{"dc":["power"]}},"k":"num_crossed","u":{"BTU/h":[["/",3.4121416351330756]],"GW":[["/",1e-09]],"MW":[["/",1e-06]],"TW":[["/",1e-12]],"W":[],"kW":[["/",0.001]],"mW":[["/",1000.0]]}},"remote.turned_off":{"d":{"remote":{}},"k":"target","to":["off"]},"remote.turned_on":{"d":{"remote":{}},"k":"target","to":["on"]},"scene.activated":{"d":{"scene":{}},"k":"stateless"},"schedule.block_ended":{"d":{"schedule":{}},"k":"target","to":["off"]},"schedule.block_started":{"d":{"schedule":{}},"from":["off","on"],"k":"transition","to":["on"]},"siren.turned_off":{"d":{"siren":{}},"k":"target","to":["off"]},"siren.turned_on":{"d":{"siren":{}},"k":"target","to":["on"]},"sun.elevation_changed":{"d":{"sun":{"attr":"elevation"}},"k":"num_changed","only":"sun.sun","vu":"\u00b0"},"sun.elevation_crossed_threshold":{"d":{"sun":{"attr":"elevation"}},"k":"num_crossed","only":"sun.sun","vu":"\u00b0"},"switch.turned_off":{"d":{"input_boolean":{},"switch":{}},"k":"target","to":["off"]},"switch.turned_on":{"d":{"input_boolean":{},"switch":{}},"k":"target","to":["on"]},"temperature.changed":{"d":{"climate":{"attr":"current_temperature","ua":"temperature_unit"},"sensor":{"dc":["temperature"]},"water_heater":{"attr":"current_temperature","ua":"temperature_unit"},"weather":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_changed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"temperature.crossed_threshold":{"d":{"climate":{"attr":"current_temperature","ua":"temperature_unit"},"sensor":{"dc":["temperature"]},"water_heater":{"attr":"current_temperature","ua":"temperature_unit"},"weather":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_crossed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"timer.cancelled":{"d":{"timer":{"attr":"last_transition"}},"k":"target","to":["cancelled"]},"timer.finished":{"d":{"timer":{"attr":"last_transition"}},"k":"target","to":["finished"]},"timer.paused":{"d":{"timer":{"attr":"last_transition"}},"k":"target","to":["paused"]},"timer.restarted":{"d":{"timer":{"attr":"last_transition"}},"k":"target","to":["restarted"]},"timer.started":{"d":{"timer":{"attr":"last_transition"}},"k":"target","to":["started"]},"update.became_available":{"d":{"update":{}},"k":"target","to":["on"]},"vacuum.errored":{"d":{"vacuum":{}},"k":"target","to":["error"]},"vacuum.paused_cleaning":{"d":{"vacuum":{}},"k":"target","to":["paused"]},"vacuum.returned_to_dock":{"d":{"vacuum":{}},"k":"target","to":["docked"]},"vacuum.started_cleaning":{"d":{"vacuum":{}},"k":"target","to":["cleaning"]},"vacuum.started_returning":{"d":{"vacuum":{}},"k":"target","to":["returning"]},"valve.closed":{"d":{"valve":{"attr":"is_closed"}},"from":[false],"k":"transition","to":[true]},"valve.opened":{"d":{"valve":{"attr":"is_closed"}},"from":[true],"k":"transition","to":[false]},"vibration.cleared":{"d":{"binary_sensor":{"dc":["vibration"]}},"k":"target","to":["off"]},"vibration.detected":{"d":{"binary_sensor":{"dc":["vibration"]}},"k":"target","to":["on"]},"water_heater.operation_mode_changed":{"d":{"water_heater":{}},"k":"target"},"water_heater.target_temperature_changed":{"d":{"water_heater":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_changed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"water_heater.target_temperature_crossed_threshold":{"d":{"water_heater":{"attr":"temperature","ua":"temperature_unit"}},"full":true,"k":"num_crossed","u":{"K":[["-",273.15]],"\u00b0C":[],"\u00b0F":[["-",32.0],["/",1.8]]}},"water_heater.turned_off":{"d":{"water_heater":{}},"k":"target","to":["off"]},"water_heater.turned_on":{"d":{"water_heater":{}},"from":["off"],"k":"origin"},"window.closed":{"d":{"binary_sensor":{"dc":["window"],"tv":"off"},"cover":{"attr":"is_closed","dc":["window"],"tv":true}},"k":"cover"},"window.opened":{"d":{"binary_sensor":{"dc":["window"],"tv":"on"},"cover":{"attr":"is_closed","dc":["window"],"tv":false}},"k":"cover"}}/* SBX_ETRIG:end */;
// the ones with rules of their own (their trigger classes override the checks)
export const SBX_ETRIG_OWN = {
  'event.received': { k: 'stateless', d: { event: {} }, evt: 'options' },
  'doorbell.rang': { k: 'stateless', d: { event: { dc: ['doorbell'] } }, evt: ['ring'] },
  'counter.incremented': { k: 'counter', d: { counter: {} }, op: 'up' },
  'counter.decremented': { k: 'counter', d: { counter: {} }, op: 'down' },
  'counter.maximum_reached': { k: 'counter', d: { counter: {} }, op: 'max' },
  'counter.minimum_reached': { k: 'counter', d: { counter: {} }, op: 'min' },
  'counter.reset': { k: 'counter', d: { counter: {} }, op: 'reset' },
  'select.selection_changed': { k: 'changed', d: { select: {}, input_select: {} } },
  'media_player.muted': { k: 'target', d: { media_player: { attr: 'is_volume_muted' } }, to: [true] },
  'media_player.unmuted': { k: 'target', d: { media_player: { attr: 'is_volume_muted' } }, to: [false] },
  // 0.20.1, Home Assistant 2026.12: buttons, event buttons too (device class button). Pressed fires on the first of
  // single_press, press_end, press_start the event entity declares, or multi_press with press_count; held on the first
  // of long_press_start, long_press_end, again every interval while held (up to 30 s); hold ended on long_press_end
  // when it declares both. `since`: what an older Home Assistant doesn't have
  'button.pressed': { k: 'stateless', d: { button: {}, input_button: {}, event: { dc: ['button'], since: '2026.12' } }, btn: 'pressed' },
  'button.held': { k: 'stateless', d: { event: { dc: ['button'] } }, btn: 'held', since: '2026.12' },
  'button.hold_ended': { k: 'stateless', d: { event: { dc: ['button'] } }, btn: 'hold_ended', since: '2026.12' },
};
// 2026.12's button.held: how long a hold can repeat (HOLD_TIMEOUT)
export const SBX_HOLD_MS = 30000;
// a press's value: SBX_PRESS, SBX_PRESS + an event type, or SBX_PRESS + 'multi_press#3' (a press count) → its attributes
export function sbxPressAttrs(v) {
  const type = String(v || '').slice(SBX_PRESS.length);
  if (!type) return undefined;
  const m = /^(.+)#(\d+)$/.exec(type);
  return m ? { event_type: m[1], press_count: +m[2] } : { event_type: type };
}
// (0.39.0b12) the states a trigger on a state waits for: its own, or, for a mode, those picked in its options (a thermostat's, a humidifier's, a
// water heater's)
export const sbxTo = (spec, t) => { const o = (t && t.options) || {}; return spec.to != null ? spec.to : o.hvac_mode ?? o.mode ?? o.operation_mode; };
// the triggers the sandbox follows; the rest it says it can't, and Run with that trigger stands in. Since 0.11.1 also
// zone, sun, Home Assistant starting and stopping, webhooks, tags, calendars, Assist sentences and device triggers
// (one on an entity followed as the state trigger it stands for; an integration's own, a ZHA or Z-Wave button say,
// done by you from the drawer)
export const SBX_PLATS = new Set(['state', 'numeric_state', 'event', 'time', 'time_pattern', 'template', 'mqtt', 'zone', 'sun', 'homeassistant', 'webhook', 'tag', 'calendar', 'conversation', 'device']);
// ---- device triggers, conditions and actions on an entity, as the state ones they stand for (0.11.1). entOf: the
// entity id for an entity registry id (the editor stores those)
export const SBX_DEV_STATE = { opened: 'open', closed: 'closed', opening: 'opening', closing: 'closing', locked: 'locked', unlocked: 'unlocked', jammed: 'jammed', locking: 'locking', unlocking: 'unlocking', open: 'open', idle: 'idle', paused: 'paused', playing: 'playing', buffering: 'buffering', cleaning: 'cleaning', docked: 'docked', returning: 'returning', armed_away: 'armed_away', armed_home: 'armed_home', armed_night: 'armed_night', armed_vacation: 'armed_vacation', armed_custom_bypass: 'armed_custom_bypass', disarmed: 'disarmed', triggered: 'triggered', arming: 'arming', pending: 'pending', mowing: 'mowing', error: 'error' };
// a binary sensor's device trigger or condition type, on or off: motion → on, no_motion → off; a lock's is the other
// way round (on means unlocked)
export function sbxBinOn(type) {
  const ty = String(type).replace(/^is_/, '');
  if (ty === 'locked') return 'off';
  if (ty === 'not_locked') return 'on';
  if (ty === 'turned_off' || ty === 'off') return 'off';
  return /^(no|not)_/.test(ty) ? 'off' : 'on';
}
export function sbxDevEnt(x, entOf) {
  if (!x || x.entity_id == null) return null;
  const e = String(toList(x.entity_id)[0]);
  const id = EXACT_RE.test(e) ? e : entOf ? entOf(e) : null;
  return id && EXACT_RE.test(id) ? id : null;
}
export function sbxDevTrig(t, entOf) {
  if (!t || typeof t !== 'object' || (t.trigger || t.platform) !== 'device' || !t.type) return null;
  const ent = sbxDevEnt(t, entOf);
  if (!ent) return null;
  const dom = ent.split('.')[0], ty = String(t.type), keep = { _dev: t };
  ['id', 'enabled', 'for', 'variables'].forEach((k) => { if (t[k] !== undefined) keep[k] = t[k]; });
  const st = (to, from) => Object.assign({ trigger: 'state', entity_id: ent }, to !== undefined ? { to } : {}, from !== undefined ? { from } : {}, keep);
  const num = (attribute) => (t.above == null && t.below == null ? null : Object.assign({ trigger: 'numeric_state', entity_id: ent }, attribute ? { attribute } : {}, t.above != null ? { above: t.above } : {}, t.below != null ? { below: t.below } : {}, keep));
  if (ty === 'changed_states') return st(null);
  if (dom === 'binary_sensor') return st(sbxBinOn(ty));
  if (ty === 'turned_on') return st('on');
  if (ty === 'turned_off') return st('off');
  if (dom === 'sensor') return num(null);
  if (dom === 'cover' && (ty === 'position' || ty === 'tilt_position')) return num(ty === 'position' ? 'current_position' : 'current_tilt_position');
  if (dom === 'climate') return ty === 'hvac_mode_changed' ? st(t.to != null ? t.to : null) : ty === 'current_temperature_changed' ? num('current_temperature') : ty === 'current_humidity_changed' ? num('current_humidity') : null;
  if ((dom === 'device_tracker' || dom === 'person') && (ty === 'enters' || ty === 'leaves')) return Object.assign({ trigger: 'zone', entity_id: ent, zone: t.zone, event: ty === 'enters' ? 'enter' : 'leave' }, keep);
  if ((dom === 'select' || dom === 'input_select') && ty === 'current_option_changed') return st(t.to != null ? t.to : null, t.from != null ? t.from : undefined);
  if ((dom === 'button' || dom === 'input_button' || dom === 'event') && (ty === 'pressed' || ty === 'event')) return st(null);
  if (SBX_DEV_STATE[ty]) return st(SBX_DEV_STATE[ty]);
  return null;
}
export function sbxDevCond(c, entOf) {
  if (!c || !c.type) return null;
  const ent = sbxDevEnt(c, entOf);
  if (!ent) return null;
  const dom = ent.split('.')[0], ty = String(c.type), keep = c.for !== undefined ? { for: c.for } : {};
  const st = (state, attribute) => Object.assign({ condition: 'state', entity_id: ent, state }, attribute ? { attribute } : {}, keep);
  const num = (attribute) => (c.above == null && c.below == null ? null : Object.assign({ condition: 'numeric_state', entity_id: ent }, attribute ? { attribute } : {}, c.above != null ? { above: c.above } : {}, c.below != null ? { below: c.below } : {}));
  if (dom === 'binary_sensor') return st(sbxBinOn(ty));
  if (ty === 'is_on') return st('on');
  if (ty === 'is_off') return st('off');
  if (dom === 'sensor') return num(null);
  if (dom === 'cover' && (ty === 'is_position' || ty === 'is_tilt_position')) return num(ty === 'is_position' ? 'current_position' : 'current_tilt_position');
  if (dom === 'climate' && ty === 'is_hvac_mode' && c.hvac_mode != null) return st(c.hvac_mode);
  if (dom === 'climate' && ty === 'is_preset_mode' && c.preset_mode != null) return st(c.preset_mode, 'preset_mode');
  if ((dom === 'select' || dom === 'input_select') && ty === 'selected_option' && c.option != null) return st(c.option);
  const m = /^is_(.+)$/.exec(ty);
  if (m && SBX_DEV_STATE[m[1]]) return st(SBX_DEV_STATE[m[1]]);
  if (m && Object.values(SBX_DEV_STATE).includes(m[1])) return st(m[1]);
  return null;
}
// a device action on an entity, as the action it stands for: [service, data] or null
export function sbxDevAct(a, entOf) {
  if (!a || !a.type) return null;
  const ent = sbxDevEnt(a, entOf);
  if (!ent) return null;
  const dom = ent.split('.')[0], ty = String(a.type);
  // (after 0.39.0b15: how bright, and a step up or down of 10 %, as Home Assistant has it: they were passed over)
  if (dom === 'light' && ty === 'turn_on' && a.brightness_pct != null) return ['light.turn_on', { brightness_pct: a.brightness_pct }, ent];
  if (['turn_on', 'turn_off', 'toggle'].includes(ty)) return [dom + '.' + ty, {}, ent];
  if (dom === 'light' && ['brightness_increase', 'brightness_decrease'].includes(ty)) return ['light.turn_on', { brightness_step_pct: ty === 'brightness_increase' ? 10 : -10 }, ent];
  if (dom === 'light' && ty === 'flash') return ['light.turn_on', {}, ent];
  if (dom === 'lock' && ['lock', 'unlock', 'open'].includes(ty)) return ['lock.' + ty, {}, ent];
  if (dom === 'cover' && ['open', 'close', 'stop'].includes(ty)) return ['cover.' + ty + '_cover', {}, ent];
  if (dom === 'cover' && ty === 'set_position') return ['cover.set_cover_position', { position: a.position }, ent];
  if (dom === 'alarm_control_panel' && /^(arm_|disarm|trigger)/.test(ty)) return ['alarm_control_panel.alarm_' + ty, {}, ent];
  if (dom === 'climate' && ty === 'set_hvac_mode') return ['climate.set_hvac_mode', { hvac_mode: a.hvac_mode }, ent];
  if (dom === 'climate' && ty === 'set_preset_mode') return ['climate.set_preset_mode', { preset_mode: a.preset_mode }, ent];
  if ((dom === 'button' || dom === 'input_button') && ty === 'press') return [dom + '.press', {}, ent];
  if ((dom === 'select' || dom === 'input_select') && ty === 'select_option') return [dom + '.select_option', { option: a.option }, ent];
  if (dom === 'vacuum' && ['clean', 'dock'].includes(ty)) return ['vacuum.' + (ty === 'clean' ? 'start' : 'return_to_base'), {}, ent];
  return null;
}
// an integration's own device trigger (no entity): what makes it one; two triggers with the same key are the same
// button. The keys besides these name the press: type, subtype, and the integration's own (zha's, deCONZ's …)
// what names a device trigger, rather than what it's set to
export const SBX_DEV_IDENT = new Set(['domain', 'device_id', 'type', 'subtype', 'entity_id', 'property', 'property_key', 'endpoint', 'command_class', 'discovery_id']);
export const SBX_DEV_SKIP = new Set(['trigger', 'platform', 'id', 'enabled', 'for', 'variables', 'metadata', 'alias']);
export function sbxPressKey(t) {
  const o = {};
  // (keys with an underscore are the sandbox's own: a trigger it rewrote keeps the original under _dev)
  Object.keys(t).filter((k) => !SBX_DEV_SKIP.has(k) && k[0] !== '_').sort().forEach((k) => { o[k] = t[k]; });
  return JSON.stringify(o);
}
// ---- a device's own triggers (0.13.0) ----------------------------------------------------------------------------
// what's pressed (pick: a press key read back) starts a device trigger when every setting the trigger has is the
// pressed one's, as in Home Assistant: one set to a scene button's KeyPressed starts on that only, one with no value
// set on any. Any other trigger fired from the Press row is the one pressed, setting for setting
export function sbxPressHits(t, pick) {
  if (!t || !pick) return false;
  if ((t.trigger || t.platform) !== 'device') return sbxPressKey(t) === sbxPressKey(pick);
  const same = (a, b) => ((a !== null && typeof a === 'object') || (b !== null && typeof b === 'object') ? canonJSON(a) === canonJSON(b) : String(a) === String(b));
  return Object.keys(t).filter((k) => !SBX_DEV_SKIP.has(k)).every((k) => k in pick && same(t[k], pick[k]));
}
// a device trigger's settings chosen from its capabilities (Home Assistant's extra_fields): the select ones, each
// with its options as [value, label]
export function sbxDevFields(caps) {
  return toList(caps && caps.extra_fields).filter((f) => f && f.type === 'select' && Array.isArray(f.options) && f.options.length && typeof f.name === 'string' && !SBX_DEV_SKIP.has(f.name))
    .map((f) => ({ name: f.name, required: !!f.required, options: f.options.map((o) => (Array.isArray(o) ? [o[0], String(o[1] != null ? o[1] : o[0])] : [o, String(o)])) }));
}
// what the Press row offers of a device's own triggers: those with no entity (the others are its entities' states,
// set on the Set row), and not those that ask for a setting it can't offer a choice for (a Z-Wave value's command
// class and property)
export function sbxDevPressable(t, caps) {
  if (!t || typeof t !== 'object' || t.entity_id != null || !t.device_id) return false;
  // a Z-Wave value updated: the Z-Wave row's, from the node's values (0.13.0); a Notification event with no choice
  // to offer (Home Assistant's are typed in): only those the automations use, as they're set
  if (t.domain === 'zwave_js' && /^(zwave_js\.value_updated\.|event\.notification\.)/.test(String(t.type))) return false;
  const sel = new Set(sbxDevFields(caps).map((f) => f.name));
  return !toList(caps && caps.extra_fields).some((f) => f && f.required && !sel.has(f.name));
}
// ---- Z-Wave values (0.13.0) -----------------------------------------------------------------------------------------
// A Z-Wave device's values come from functions_board/zwave_values: { node_id, home_id, values: [{ id, cc, cc_name,
// endpoint, property, property_name, property_key, property_key_name, label, type, states: [[raw, label]], value,
// stateful, notification_type, entities: [[entity id, state key]] }] }. A value that holds (a lock's mode, a door's
// state) is updated: Home Assistant's zwave_js.value_updated triggers hear it, and the entities that show it follow.
// A stateless one (a scene button) is a value notification: the zwave_js_value_notification event, and its event
// entity. A Notification value is a state (door open), only updated: Z-Wave JS fires no notification event for it.
// An event-type Notification (a keypad unlock) has no value: it's the zwave_js_notification event, from the Press row.
// Home Assistant's value id: node, command class, endpoint, property and key
export const sbxZwId = (node, cc, ep, prop, key) => `${node}-${cc}-${ep || 0}-${prop}` + (key != null && key !== '' ? `-${key}` : '');
// a trigger's setting as Home Assistant's schema reads it: Coerce(int), else the text ("001" is 1, as in Home
// Assistant: a trigger with property_key "001" never matches the value keyed "001")
export const sbxZwInt = (v) => (typeof v === 'number' ? Math.trunc(v) : typeof v === 'string' && /^\s*[-+]?\d+\s*$/.test(v) ? parseInt(v, 10) : v);
// from and to of a value-updated trigger, as Home Assistant reads them (zwave_js VALUE_SCHEMA): a boolean word, an
// integer, a float, hex digits (a bitmask), else the text
export function sbxZwCoerce(v) {
  if (typeof v !== 'string') return v;
  const w = v.toLowerCase().trim();
  if (['true', 'yes', 'on', 'enable'].includes(w)) return true;
  if (['false', 'no', 'off', 'disable'].includes(w)) return false;
  if (/^[-+]?\d+$/.test(w)) return parseInt(w, 10);
  if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/.test(w)) return parseFloat(w);
  if (/^(0x)?[0-9a-f]+$/.test(w)) return parseInt(w.replace(/^0x/, ''), 16);
  return v;
}
export function sbxZwMatch(m, label, raw) {
  if (m === undefined || m === null || m === '*') return true;
  if (Array.isArray(m)) return m.map(sbxZwCoerce).some((x) => sbxPyEq(x, label) || sbxPyEq(x, raw));
  const x = sbxZwCoerce(m);
  return x === '*' || sbxPyEq(x, label) || sbxPyEq(x, raw);
}
// a value's state label (its states map), else the raw value
export const sbxZwLabel = (v, raw) => { const s = (v.states || []).find((x) => sbxPyEq(x[0], raw) || String(x[0]) === String(raw)); return s ? s[1] : raw; };
// the state of an entity that shows a value, as Home Assistant's Z-Wave platform works it out (binary sensor, sensor,
// select, switch, lock); null for one the sandbox leaves as it is
export function sbxZwState(entityId, v, raw, stateKey) {
  const dom = entityId.split('.')[0];
  if (!['binary_sensor', 'sensor', 'switch', 'lock', 'select'].includes(dom)) return null;
  if (raw == null) return 'unknown';
  if (dom === 'binary_sensor') return (stateKey != null ? parseInt(raw, 10) === +stateKey : !!raw) ? 'on' : 'off';
  if (dom === 'switch') return raw ? 'on' : 'off';
  if (dom === 'lock') { if (v.cc === 98 && raw === 254) return 'unknown'; return sbxPyEq(raw, v.cc === 98 ? 255 : 1) ? 'locked' : 'unlocked'; }
  const l = sbxZwLabel(v, raw);
  return typeof l === 'boolean' ? (l ? 'True' : 'False') : String(l);
}
// a Z-Wave device trigger, as Home Assistant attaches it (its device_trigger.py): a scene button or a Notification as
// the event the integration fires, a value updated as the zwave_js.value_updated trigger
export function sbxDevZwave(t) {
  if (!t || typeof t !== 'object' || (t.trigger || t.platform) !== 'device' || t.domain !== 'zwave_js') return null;
  const ty = String(t.type || ''), keep = { _dev: t, _zw: true }, put = (o, k, to, f) => { const v = t[k]; if (v !== undefined && v !== null && v !== '') o[to || k] = f ? f(v) : v; };
  ['id', 'enabled', 'variables'].forEach((k) => { if (t[k] !== undefined) keep[k] = t[k]; });
  if (/^event\.value_notification\./.test(ty)) {
    const ed = { device_id: t.device_id };
    put(ed, 'command_class', null, sbxZwInt); put(ed, 'property'); put(ed, 'property_key'); put(ed, 'endpoint', null, sbxZwInt); put(ed, 'value', 'value_raw', sbxZwInt);
    return Object.assign({ trigger: 'event', event_type: 'zwave_js_value_notification', event_data: ed }, keep);
  }
  if (ty === 'event.notification.entry_control' || ty === 'event.notification.notification') {
    const ed = { device_id: t.device_id };
    put(ed, 'command_class', null, sbxZwInt);
    if (ty === 'event.notification.entry_control') { put(ed, 'event_type', null, sbxZwInt); put(ed, 'data_type', null, sbxZwInt); }
    else { put(ed, 'label'); put(ed, 'event_label'); put(ed, 'event', null, sbxZwInt); put(ed, 'type.', 'type', sbxZwInt); }
    return Object.assign({ trigger: 'event', event_type: 'zwave_js_notification', event_data: ed }, keep);
  }
  if (/^zwave_js\.value_updated\./.test(ty)) {
    const out = { trigger: 'zwave_js.value_updated', device_id: [t.device_id] };
    ['command_class', 'property', 'property_key', 'endpoint', 'from', 'to'].forEach((k) => put(out, k));
    return Object.assign(out, keep);
  }
  return null;
}
// an Assist sentence template as a pattern: [optional words], (one|or|another), {slot}; slots come back by name
export function sbxSentence(tpl) {
  const names = [];
  let src = '', i = 0;
  const s = String(tpl).toLowerCase().trim();
  for (; i < s.length; i++) {
    const ch = s[i];
    if (ch === '{') { const j = s.indexOf('}', i); const n = s.slice(i + 1, j < 0 ? s.length : j).split(':')[0].trim(); names.push(n); src += '(.+?)'; i = j < 0 ? s.length : j; }
    else if (ch === '[') src += '(?:';
    else if (ch === ']') src += ')?';
    else if (ch === '(') src += '(?:';
    else if (ch === ')') src += ')';
    else if (ch === '|') src += '|';
    else if (ch === ' ') src += '\\s*';
    else src += ch.replace(/[.*+?^$\\/]/g, '\\$&');
  }
  let re = null;
  try { re = new RegExp('^\\s*' + src + '\\s*[.!?]?\\s*$', 'i'); } catch (e) { re = null; }
  return { names, match: (said) => { if (!re) return null; const m = re.exec(String(said).toLowerCase().trim()); if (!m) return null; const slots = {}; names.forEach((n, k) => { slots[n] = m[k + 1]; }); return slots; } };
}
export function sbxSay(tpl) {
  let s = String(tpl), prev;
  do { prev = s; s = s.replace(/\[[^[\]]*\]/g, ''); } while (s !== prev);
  do { prev = s; s = s.replace(/\(([^()|]*)(\|[^()]*)?\)/g, '$1'); } while (s !== prev);
  return s.replace(/\{([^}:]+)(:[^}]*)?\}/g, '{$1}').replace(/\s+/g, ' ').trim();
}
