// The label manager (0.36.0, lib/labels.js): what has each label across every kind, labels alike by name, and the
// writes that merge, add or take off a label. Run: node --test tests/labels.test.js
const lib = require('./lib/board-lib');
const { check } = require('./lib/check');
const { labelUsage, labelKind, labelKey, labelsAlike, mergeWrites, labelWrite } = lib;

const labels = [{ label_id: 'garage', name: 'Garage' }, { label_id: 'garage_2', name: 'garage-doors' }, { label_id: 'garage_doors', name: 'Garage doors' }, { label_id: 'old', name: 'Old' }, { label_id: 'bus', name: 'Bus' }];
const ents = [
  { entity_id: 'automation.door', platform: 'automation', labels: ['garage', 'garage_2'] },
  { entity_id: 'script.flash', platform: 'script', labels: ['garage'] },
  { entity_id: 'input_boolean.away', platform: 'input_boolean', labels: ['garage_2'] },
  { entity_id: 'sensor.avg', platform: 'template', labels: ['garage'] },
  { entity_id: 'light.porch', platform: 'hue', labels: ['garage_doors'] },
  { entity_id: 'scene.night', platform: 'homeassistant', labels: [] },
];
const devs = [{ id: 'd1', labels: ['garage'] }];
const areas = [{ area_id: 'drive', labels: ['garage_2'] }];
const use = labelUsage(labels, ents, devs, areas, (l) => l === 'garage');
const g = use.find((u) => u.label_id === 'garage'), g2 = use.find((u) => u.label_id === 'garage_2');
check('what has each label, by kind: an automation, a script, a helper by its domain or its platform (a template sensor), a device, an area',
  g.fn && g.n === 4 && g.by.automation.join() === 'automation.door' && g.by.script.length === 1 && g.by.helper.join() === 'sensor.avg' && g.by.device.join() === 'device:d1'
    && g2.by.helper.join() === 'input_boolean.away' && g2.by.area.join() === 'area:drive' && !g2.fn, use);
check('... an entity of no other kind is "other", and a label nothing has counts none', labelKind({ entity_id: 'light.porch', platform: 'hue' }) === 'entity' && use.find((u) => u.label_id === 'old').n === 0, null);
check('labels alike: case, spaces, punctuation and a plural aside ("garage-doors" and "Garage doors"); "Garage" isn\'t "Garage doors", and a short name keeps its s ("Bus")',
  JSON.stringify(labelsAlike(use)) === JSON.stringify([['garage_2', 'garage_doors']]) && labelKey('Bus') === 'bus' && labelKey('Lights') === 'light', labelsAlike(use));
const mw = mergeWrites('garage_2', 'garage', ents, devs, areas);
check('a merge: everything with the label gets the other instead (once, keeping the rest of its labels), entities, devices and areas',
  JSON.stringify(mw) === JSON.stringify([
    { reg: 'entity', data: { entity_id: 'automation.door', labels: ['garage'] } },
    { reg: 'entity', data: { entity_id: 'input_boolean.away', labels: ['garage'] } },
    { reg: 'area', data: { area_id: 'drive', labels: ['garage'] } },
  ]), mw);
check('adding a label: to an entity, a device, an area; none when it already has it, or the entity has no registry entry',
  labelWrite('light.porch', 'old', true, ents, devs, areas).data.labels.join() === 'garage_doors,old' && labelWrite('device:d1', 'old', true, ents, devs, areas).reg === 'device'
    && labelWrite('area:drive', 'old', true, ents, devs, areas).data.labels.join() === 'garage_2,old' && labelWrite('script.flash', 'garage', true, ents, devs, areas) === null
    && labelWrite('light.yaml', 'old', true, ents, devs, areas) === null, null);
check('taking a label off: only that one', labelWrite('automation.door', 'garage', false, ents, devs, areas).data.labels.join() === 'garage_2' && labelWrite('scene.night', 'garage', false, ents, devs, areas) === null, null);
