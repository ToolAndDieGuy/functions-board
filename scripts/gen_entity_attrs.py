"""Write the attributes Home Assistant itself names, from its own code, into
custom_components/functions_board/frontend/lib/attrs.js (0.35.0: Home health's "an attribute the entity never has").

Home health reads which attributes an entity has had from the recorder's history. These lists are what it never
reports, however rarely an entity shows them:
  COMMON_ATTRS      the attributes any entity may have (homeassistant.const's ATTR_*);
  DOMAIN_ATTRS      each kind's own (its component's ATTR_* constants, or the enums they became in 2027.1), which an entity of that kind may show only in
                    some states (a light's brightness when it's on, a player's title while it plays);
  UNRECORDED_ATTRS  attributes some entity keeps out of the recorder (_unrecorded_attributes and
                    _entity_component_unrecorded_attributes anywhere in Home Assistant), so history can't show them.
Rerun after moving to a newer Home Assistant (`venv314/bin/python scripts/gen_entity_attrs.py`); `--check` fails when
the file is out of date.
"""
import ast
import importlib
import json
import sys
from enum import StrEnum
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'custom_components/functions_board/frontend/lib/attrs.js'
UNREC = ('_unrecorded_attributes', '_entity_component_unrecorded_attributes')
# kinds of entity besides Home Assistant's platforms: helpers and the integrations that make entities of their own kind
MORE = ['automation', 'counter', 'device_tracker', 'group', 'input_boolean', 'input_button', 'input_datetime',
        'input_number', 'input_select', 'input_text', 'person', 'scene', 'schedule', 'script', 'sun', 'timer', 'zone']


def attr_consts(mod, retired=False):
    """The attributes a module names: its ATTR_ constants, and since Home Assistant 2027.1 the enums they became
    (LightEntityStateAttribute, LightServiceArgument). retired: those on their way out too, for the homes not there yet"""
    out = set()
    for k, v in vars(mod).items():
        if isinstance(v, type) and issubclass(v, StrEnum) and k.endswith(('Attribute', 'ServiceArgument')):
            out |= {x.value for x in v}
            continue
        if retired and k.startswith('_DEPRECATED_ATTR_'):
            k, v = k[len('_DEPRECATED_'):], getattr(v, 'enum', getattr(v, 'value', None))
        if k.startswith('ATTR_') and isinstance(v, str):
            out.add(str(v))
    return out


def domains():
    from homeassistant.const import Platform
    return sorted({p.value for p in Platform} | set(MORE))


def domain_attrs():
    out = {}
    for dom in domains():
        names = set()
        for sub in ('', '.const'):
            try:
                names |= attr_consts(importlib.import_module('homeassistant.components.' + dom + sub), retired=True)
            except Exception:  # a kind whose module can't be imported here keeps what the other gave
                pass
        if names:
            out[dom] = sorted(names)
    return out


def module_consts(tree):
    """A file's own constants: NAME = 'text'"""
    out = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            for t in node.targets:
                if isinstance(t, ast.Name):
                    out[t.id] = node.value.value
    return out


ATTR_NAME = __import__('re').compile(r'^[a-z][a-z0-9_]*$')


def from_classes(modname):
    """the module's classes' own unrecorded sets, read by importing it; None when it can't be imported here"""
    try:
        mod = importlib.import_module(modname)
    except Exception:
        return None
    out = set()
    for obj in vars(mod).values():
        if isinstance(obj, type) and obj.__module__ == modname:
            for key in UNREC:
                v = obj.__dict__.get(key)
                if isinstance(v, frozenset):
                    out |= {str(x) for x in v}
    return out


def unrecorded():
    """attributes some entity keeps out of the recorder. MATCH_ALL ('*', an entity that records none) isn't listed:
    Home health finds that in the history itself (rows with no attributes at all)"""
    import homeassistant
    import homeassistant.const as hc
    root = Path(homeassistant.__file__).parent
    base = {k: v for k, v in vars(hc).items() if isinstance(v, str)}
    found = set()
    for comp in sorted((root / 'components').iterdir()):
        if not comp.is_dir():
            continue
        trees = {}
        for f in comp.glob('*.py'):
            try:
                trees[f.name] = ast.parse(f.read_text(encoding='utf-8'))
            except (SyntaxError, UnicodeDecodeError):
                continue
        # names from the component's const.py and its own module, then Home Assistant's
        shared = dict(base)
        for name in ('const.py', '__init__.py'):
            if name in trees:
                shared.update(module_consts(trees[name]))
        for fname, tree in trees.items():
            if not any(isinstance(n, ast.Name) and n.id in UNREC for n in ast.walk(tree)):
                continue
            modname = 'homeassistant.components.' + comp.name + ('' if fname == '__init__.py' else '.' + fname[:-3])
            got = from_classes(modname)
            if got is not None:
                found |= got
                continue
            names = {**shared, **module_consts(tree)}
            for node in ast.walk(tree):
                if isinstance(node, (ast.Assign, ast.AnnAssign)):
                    targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                    if not any(isinstance(t, ast.Name) and t.id in UNREC for t in targets) or node.value is None:
                        continue
                    for x in ast.walk(node.value):
                        if isinstance(x, ast.Constant) and isinstance(x.value, str):
                            found.add(x.value)
                        elif isinstance(x, ast.Name) and x.id in names:
                            found.add(names[x.id])
                        elif isinstance(x, ast.Attribute) and x.attr.startswith('ATTR_') and x.attr in names:
                            found.add(names[x.attr])
    return sorted(x for x in found if ATTR_NAME.match(x))


def text():
    from homeassistant.const import __version__
    import homeassistant.const as hc
    dump = lambda v: json.dumps(v, indent=None, separators=(', ', ': '))
    return ('// Generated by scripts/gen_entity_attrs.py from Home Assistant ' + __version__ + ': do not edit by hand.\n'
            '// Attributes Home Assistant itself names: any entity\'s, each kind\'s own, and those kept out of the recorder.\n'
            '// Home health never reports one of these as an attribute an entity never has.\n'
            'export const COMMON_ATTRS = ' + dump(sorted(attr_consts(hc))) + ';\n'
            'export const DOMAIN_ATTRS = ' + dump(domain_attrs()) + ';\n'
            'export const UNRECORDED_ATTRS = ' + dump(unrecorded()) + ';\n')


if __name__ == '__main__':
    want = text()
    if '--check' in sys.argv:
        have = OUT.read_text() if OUT.exists() else ''
        strip = lambda t: t.split('\n', 1)[1] if t else t
        if strip(have) != strip(want):
            sys.exit('lib/attrs.js is out of date: rerun scripts/gen_entity_attrs.py')
        print('lib/attrs.js is up to date')
    else:
        OUT.write_text(want)
        print('wrote', OUT)
