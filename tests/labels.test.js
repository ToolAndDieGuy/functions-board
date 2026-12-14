// The label manager (0.36.0, lib/labels.js): what has each label across every kind, labels alike by name, and the
// writes that merge, add or take off a label. Run: node --test tests/labels.test.js
const lib = require('./lib/board-lib');
const { check } = require('./lib/check');
const { labelUsage, labelKind, labelKey, labelStem, labelsAlike, labelRefs, holderOf } = lib;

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
const alike = labelsAlike(use);
check('labels alike: the same name but for case, spaces and punctuation ("garage-doors" and "Garage doors"); "Garage" isn\'t "Garage doors"',
  JSON.stringify(alike) === JSON.stringify([{ ids: ['garage_2', 'garage_doors'], how: 'same' }]), alike);
// (0.36.1, B11) Unicode kept; a plural only a guess, said so
check('B11 a name in another script or with accents is compared, not emptied', labelKey('灯光') === '灯光' && labelKey('Café-Bar') === 'cafébar' && labelKey('CAFÉ bar') === 'cafébar', null);
check('B11 maybe a plural: Garages, Batteries, Boxes, Lights; never Status, Glass, Bus',
  labelStem('garages') === 'garage' && labelStem('batteries') === 'battery' && labelStem('boxes') === 'box' && labelStem('lights') === 'light'
    && labelStem('status') === 'status' && labelStem('glass') === 'glass' && labelStem('bus') === 'bus', null);
const pl = labelsAlike(labelUsage([{ label_id: 'a', name: 'Garage' }, { label_id: 'b', name: 'Garages' }, { label_id: 's', name: 'Status' }, { label_id: 't', name: 'Statu' }, { label_id: 'x', name: '灯光' }, { label_id: 'y', name: '灯 光' }], [], [], []));
check('B11 "Garages" maybe a plural of "Garage", "Status" not alike to "Statu", the same Chinese name with a space alike',
  JSON.stringify(pl) === JSON.stringify([{ ids: ['x', 'y'], how: 'same' }, { ids: ['a', 'b'], how: 'plural' }]), pl);
// (0.36.1, B01) what refers to a label itself
const refs = labelRefs('porch_old', 'Porch old', [
  { id: 'automation.t', refs: [{ ref: 'label:porch_old' }], cfg: {} },
  { id: 'automation.n', refs: [], cfg: { actions: [{ action: 'light.turn_on', target: { entity_id: "{{ label_entities('Porch old') }}" } }] } },
  { id: 'script.i', refs: [], cfg: { sequence: [{ condition: 'template', value_template: "{{ 'porch_old' in labels('light.a') }}" }] } },
  { id: 'script.plain', refs: [], cfg: { alias: 'porch_old' } },
  { id: 'automation.other', refs: [{ ref: 'label:porch_new' }], cfg: { x: "{{ label_entities('porch_older') }}" } },
], [{ id: 'd1', cfg: { views: [{ cards: [{ type: 'tile', target: { label_id: ['porch_old'] } }] }] } }, { id: 'd2', cfg: { views: [] } }]);
check('B01 what refers to a label: a target, a template by its id or its name, a dashboard; not plain text, another label, a longer name',
  JSON.stringify(refs) === JSON.stringify([{ who: 'automation.t', how: 'target' }, { who: 'automation.n', how: 'template' }, { who: 'script.i', how: 'template' }, { who: 'dash:d1', how: 'dashboard' }]), refs);
check('a holder as the manager writes it', JSON.stringify([holderOf('light.a'), holderOf('device:d1'), holderOf('area:drive')]) === JSON.stringify([{ reg: 'entity', id: 'light.a' }, { reg: 'device', id: 'd1' }, { reg: 'area', id: 'drive' }]), null);
