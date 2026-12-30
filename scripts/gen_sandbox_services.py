"""Write what each service the sandbox acts out takes, from Home Assistant's own schemas, into
custom_components/functions_board/frontend/lib/sandbox/services.js (0.39.0b16).

Every service of these kinds is set up as Home Assistant sets it up, and its schema read: its fields, what each may be, which must be
there, which can't be said together, and what an entity has to be able to do for it. The sandbox reads a call by that
(lib/sandbox/asked.js) before it acts anything out, and tests/services.test.js holds what it acts out to every field of it, so a field
Home Assistant adds is a failing check until somebody has decided what it does. A part of a schema this script doesn't know is an
error here, never left out.
Rerun after moving to a newer Home Assistant (`venv314/bin/python scripts/gen_sandbox_services.py`); `--check` fails when the file is
out of date.
"""
import asyncio
import json
import logging
import os
import sys
import tempfile
from enum import Enum
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'custom_components/functions_board/frontend/lib/sandbox/services.js'
DOMAINS = ['alarm_control_panel', 'automation', 'button', 'climate', 'counter', 'cover', 'fan', 'humidifier', 'input_boolean', 'input_button',
           'input_datetime', 'input_number', 'input_select', 'input_text', 'light', 'lock', 'media_player', 'number', 'remote', 'select', 'siren', 'switch',
           'text', 'timer', 'vacuum', 'valve', 'water_heater']
# (these only ask something, and answer it to the run)
ASKS = {'media_player.browse_media', 'media_player.search_media'}
# who a call is for, and what a script notes beside it: said of the call, not of the service
TARGET = {'entity_id', 'device_id', 'area_id', 'floor_id', 'label_id', 'exclude', 'metadata'}


class Unknown(Exception):
    """A part of a schema this script can't read."""


def name_of(v):
    return getattr(v, '__name__', type(v).__name__)


def kind(v):
    """What a field may be: [its kind, more], as lib/sandbox/asked.js reads it."""
    import homeassistant.helpers.config_validation as cv
    import voluptuous as vol
    fixed = {cv.string: ['str'], cv.boolean: ['bool'], cv.date: ['date'], cv.time: ['time'], cv.datetime: ['datetime'], cv.entity_id: ['entity'], cv.ensure_list: ['any'],
             cv.positive_int: ['int', {'lo': 0}], cv.small_float: ['float', {'lo': 0, 'hi': 1}], cv.time_period: ['span'], cv.entity_ids: ['any'], cv.entity_ids_or_uuids: ['any'],
             cv.time_period_str: ['span'], dict: ['map'], list: ['list'], str: ['text'], bool: ['flag'], object: ['any'], cv.positive_time_period: ['span'], cv.positive_float: ['float', {'lo': 0}]}
    for k, out in fixed.items():
        if v is k:
            return out
    if isinstance(v, vol.Coerce):
        t = v.type
        if t in (int, float):
            return [t.__name__]
        if isinstance(t, type) and issubclass(t, Enum):
            return ['in', {'of': [str(x.value) for x in t]}]
        if t is tuple:
            return ['tuple']
        if t is str:
            return ['str']
        raise Unknown(f'Coerce({t})')
    if isinstance(v, vol.All):
        out, wrap = ['any', {}], any(x is cv.ensure_list or name_of(x) == 'EnsureList' for x in v.validators)
        for one in v.validators:
            if isinstance(one, vol.Range | vol.Clamp):
                more = {'lo': one.min, 'hi': one.max}
                if isinstance(one, vol.Range) and not (one.min_included and one.max_included):
                    raise Unknown('Range with an end left out')
                out[1] |= {k: x for k, x in more.items() if x is not None} | ({'clamp': True} if isinstance(one, vol.Clamp) else {})
            elif isinstance(one, vol.ExactSequence):
                out = ['seq', {'of': [kind(x) for x in one._schemas]}]
            elif isinstance(one, vol.Length):
                out[1] |= {k: x for k, x in {'min': one.min, 'max': one.max}.items() if x is not None}
            elif name_of(one) == 'Percentage':
                out[1] |= {'lo': 0, 'hi': 100}
            elif one is str.lower or name_of(one) in ('Lower', 'lower', 'Unique', 'NonEmpty'):
                pass
            else:
                k = kind(one)
                if k[0] == 'any' and out[0] != 'any':
                    continue
                # (one thing where a list is asked for is a list of it)
                out = ['each' if wrap and k[0] == 'list' else k[0], {**out[1], **(k[1] if len(k) > 1 else {})}]
        return out if out[1] else out[:1]
    if name_of(v) == 'EnsureList':
        return ['any']
    if isinstance(v, vol.In):
        return ['in', {'of': sorted(str(getattr(x, 'value', x)) for x in v.container)}]
    if isinstance(v, vol.Any):
        opts = [kind(x) for x in v.validators]
        return ['any'] if ['any'] in opts else ['or', {'of': opts}]
    if isinstance(v, bool | str | int) and not isinstance(v, type):
        return ['is', {'v': v}]
    if isinstance(v, type) and issubclass(v, Enum):
        return ['in', {'of': [str(x.value) for x in v]}]
    if isinstance(v, list) and len(v) == 1:
        return ['list', {'of': kind(v[0])}]
    if isinstance(v, dict) and not v:
        return ['map']
    if isinstance(v, vol.Schema):
        return kind(v.schema)
    raise Unknown(f'{name_of(v)} {v!r}'[:300])


def read(schema, out):
    """A service's schema, wherever its parts are, into out: { fields, req, one, only, both, odd }."""
    import voluptuous as vol
    if schema is None:
        return
    if isinstance(schema, vol.Schema):
        return read(schema.schema, out)
    if isinstance(schema, dict):
        for key, v in schema.items():
            field = str(getattr(getattr(key, 'schema', key), 'value', getattr(key, 'schema', key)))
            if field in TARGET or isinstance(key, vol.Remove):
                continue
            out['fields'][field] = kind(v)
            if isinstance(key, vol.Required) and isinstance(key.default, vol.Undefined):
                out['req'].append(field)
            if isinstance(key, vol.Inclusive):
                out['both'].setdefault(str(key.group_of_inclusion), []).append(field)
            if isinstance(key, vol.Exclusive):
                out['only'].setdefault(str(key.group_of_exclusion), []).append(field)
        return
    if isinstance(schema, vol.All):
        for x in schema.validators:
            read(x, out)
        return
    if name_of(schema) == 'AtLeastOne':
        out['one'].append([str(getattr(k, 'value', k)) for k in vars(schema)[next(iter(vars(schema)))]])
        return
    out['odd'].append(name_of(schema))


async def table():
    from homeassistant.setup import async_setup_component
    from pytest_homeassistant.common import async_test_home_assistant
    out = {}
    async with async_test_home_assistant() as hass:
        for dom in DOMAINS:
            if not await async_setup_component(hass, dom, {dom: {}}):
                raise SystemExit(f"{dom} can't be set up here")
        await hass.async_block_till_done()
        for dom in DOMAINS:
            for name, svc in sorted(hass.services.async_services()[dom].items()):
                if f'{dom}.{name}' in ASKS:
                    continue
                one = {'fields': {}, 'req': [], 'one': [], 'only': {}, 'both': {}, 'odd': []}
                try:
                    read(svc.schema, one)
                except Unknown as e:
                    raise SystemExit(f'{dom}.{name}: {e}')
                needs = getattr(svc.job.target, 'keywords', {}).get('required_features')
                out[f'{dom}.{name}'] = {**one, 'needs': sorted({int(x) for x in needs}) if needs else []}
        await hass.async_stop(force=True)
    return out


# what a part of a schema that is a function of its own does, looked at by hand: the services it may be on, and what it adds here
BY_HAND = {
    'rename': {},  # (a field under another name inside)
    'partial': {},  # (a light: its color by name and its percentages worked out, and its profile looked up: lib/sandbox/lights.js)
    '_rewrite_enqueue': {},
    '_promote_media_fields': {'fields': {'media': ['map', {'has': ['media_content_id', 'media_content_type']}]}, 'req': [], 'one': [['media', 'media_content_type'], ['media', 'media_content_id']], 'only': {'m1': ['media', 'media_content_type'], 'm2': ['media', 'media_content_id']}},
    '_validate_set_datetime_attrs': {'only': {'1': ['date', 'datetime'], '2': ['date', 'timestamp'], '3': ['time', 'datetime'], '4': ['time', 'timestamp'], '5': ['datetime', 'timestamp']}},
}


def entry(name, one):
    """A service as the page has it: f: its fields; req: those that must be there; one: of each of these, one at least; only: of each of
    these, one at most; both: these go together; needs: what an entity has to be able to do (one of these, whole); who: it is for entities."""
    for odd in one['odd']:
        if odd not in BY_HAND:
            raise SystemExit(f'{name}: {odd} is not one this script knows (BY_HAND)')
        more = BY_HAND[odd]
        one['fields'] |= more.get('fields', {})
        one['only'] |= more.get('only', {})
        one['one'] += more.get('one', [])
        one['req'] = more.get('req', one['req'])
    who = [x for x in one['one'] if set(x) <= TARGET]
    out = {'f': dict(sorted(one['fields'].items())), 'req': one['req'], 'one': [x for x in one['one'] if x not in who], 'only': [v for v in one['only'].values() if len(v) > 1], 'both': [v for v in one['both'].values() if len(v) > 1], 'needs': one['needs'], 'who': 1 if who else 0}
    return {k: v for k, v in out.items() if v or k == 'f'}


HEAD = """// Written by scripts/gen_sandbox_services.py from Home Assistant's own schemas (don't edit by hand): what each service of the kinds the
// sandbox acts out takes. f: its fields, each [its kind, more] (asked.js reads them); req: those that must be there; one: of each of these,
// one at least; only: of each of these, one at most; both: these go together, or not at all; needs: what an entity has to be able to do
// for it (one of these, whole: supported_features); who: it is for entities, and has to say which.
export const SERVICES_OF = %s;
export const SERVICES = {
%s
};
"""


def main():
    from homeassistant.const import __version__
    logging.disable(logging.CRITICAL)
    os.chdir(tempfile.mkdtemp())  # (the test Home Assistant writes its configuration under the folder it is started in)
    lines = [f'  {json.dumps(k)}: {json.dumps(entry(k, v), separators=(",", ":"))},' for k, v in asyncio.run(table()).items()]
    new = HEAD % (json.dumps(__version__), '\n'.join(lines))
    old = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
    plain = lambda t: [x for x in t.splitlines() if not x.startswith('export const SERVICES_OF')]  # noqa: E731
    if '--check' in sys.argv:
        if plain(old) != plain(new):
            now, was = set(plain(new)), set(plain(old))
            print('services.js is out of date: run scripts/gen_sandbox_services.py, then run tests/services.test.js: it names each field the sandbox does nothing with (LEAVES in lib/sandbox/effects.js)')
            print('\n'.join([f'+ {x}' for x in sorted(now - was)] + [f'- {x}' for x in sorted(was - now)]))
            return 1
        print(f'services.js is up to date ({len(lines)} services)')
        return 0
    OUT.write_text(new, encoding='utf-8')
    print(f'services.js: {len(lines)} services, from Home Assistant {__version__}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
