"""0.17.0: templates read by Home Assistant's own Jinja for Template Studio, with the place of every part's text.

The studio never parses Jinja itself. These hold the parse to Home Assistant's: the tree is the one its environment
makes, and every expression's text, cut out by its place, parses back to the very same part.
"""

from __future__ import annotations

from jinja2 import nodes
from homeassistant.core import HomeAssistant
from homeassistant.helpers.template import TemplateEnvironment
from homeassistant.setup import async_setup_component

from custom_components.functions_board import tplparse

# what people write: every kind of part, whitespace control, comments, raw, macros, loops, namespaces
CORPUS = [
    "{{ states('sensor.a') | float(0) }}",
    "{{ (states('sensor.a')|float(0) + states('sensor.b')|float(0)) / 2 | round(1) }}",
    "a\n  {%- if is_state('x', 'on') -%}\n yes {% elif y > 2 %}mid{% else %}no{% endif %} b",
    "{% set n = label_entities('w') | select('is_state', 'on') | list | count %}{{ n }} window{{ 's' if n != 1 }} open",
    "{% for e in expand('group.g') if e.state == 'on' %}{{ e.name }}{% if not loop.last %}, {% endif %}{% else %}none{% endfor %}",
    "{% set ns = namespace(c=0) %}{% for s in states.sensor %}{% do ns.update(c=ns.c+1) %}{% endfor %}{{ ns.c }}",
    "{{ {'a': 1, 'b': [1, 2]}['b'][0] }} {{ x[1:3] }} {{ not a and b or c }} {{ 1 < x <= 3 }} {{ 'x' in y }} {{ -x ** 2 }}",
    "{{ now().strftime('%H:%M') }} {{ as_timestamp(states.sensor.t.last_changed) | timestamp_custom('%H:%M') }}",
    "{# a note #}{{ trigger.to_state.state if trigger.to_state is not none else 'gone' }}",
    "{% macro hi(name, loud=false) %}hi {{ name | upper if loud else name }}{% endmacro %}{{ hi('bob', loud=true) }}",
    "{%raw%}{{ x }}{%endraw%} and {{ f(1, *args, k=2, **kw) }}",
    "{{ value_json.temp | float(0) * 1.8 + 32 }}",
    "{{ -x | abs }} {{ a ~ b ~ c }} {{ a + b + c - d }} {{ a | default('x', true) | lower | replace('a', 'b') }}",
    "{{ (a + b) * c * d }} {{ ((a + b) / 2) | float(0) | round(1) }} {{ -(x + y) | abs }}",
    "line one\r\n{{ 'two' }}\r\nthree",
]
WHOLE = ("Template", "Output", "TemplateData", "For", "If", "Assign", "AssignBlock", "ExprStmt", "Macro", "CallBlock", "FilterBlock")
PIECES = ("Keyword", "Pair", "Slice", "Operand")


def _plain(n):
    if isinstance(n, nodes.Node):
        return [type(n).__name__] + [_plain(getattr(n, f)) for f in n.fields if f != "ctx"]
    if isinstance(n, list):
        return [_plain(x) for x in n]
    return n


def _plain_json(n):
    if isinstance(n, dict) and "t" in n:
        cls = getattr(nodes, n["t"])
        return [n["t"]] + [_plain_json(n[f]) for f in cls.fields if f != "ctx"]
    if isinstance(n, list):
        return [_plain_json(x) for x in n]
    return n


async def test_tree_and_places_are_home_assistants(hass: HomeAssistant) -> None:
    env = TemplateEnvironment(hass)
    for src in CORPUS:
        res = tplparse.parse(env, src)
        assert res["ok"] and res["spans"], (src, res)
        assert _plain_json(res["tree"]) == _plain(env.parse(src)), src
        text = res["source"]
        seen = 0

        def walk(n, inner_test=False):
            nonlocal seen
            if isinstance(n, list):
                for x in n:
                    walk(x)
                return
            if not isinstance(n, dict) or "t" not in n:
                return
            if n["t"] not in WHOLE + PIECES and not inner_test:
                # every expression has a place, and its text alone is the very same part
                assert "s" in n, (src, n["t"])
                part = text[n["s"][0]:n["s"][1]]
                again = env.parse("{{ " + part + " }}").body[0].nodes[0]
                assert _plain(again) == _plain_json(n), (src, part)
                seen += 1
            for k, v in n.items():
                if k not in ("t", "l", "s"):
                    # "x is not none" is not(x is none): the test inside has no text of its own
                    walk(v, inner_test=n["t"] == "Not" and k == "node" and isinstance(v, dict) and v.get("t") == "Test")

        walk(res["tree"])
        assert seen > 0, src
    # where each tag is, braces and dashes included
    res = tplparse.parse(env, "a {{- x -}}\n b {%- if y %}c{% endif %}{# n -#}   ")
    assert [res["source"][a:b] for a, b, _ in res["tags"]] == ["{{- x -}}", "{%- if y %}", "{% endif %}", "{# n -#}"]
    assert [k for _, _, k in res["tags"]] == ["out", "stmt", "stmt", "note"]
    # plain text keeps its place too
    res = tplparse.parse(env, "ab {{ 1 }} cd")
    datas = [n for n in res["tree"]["body"][0]["nodes"] if n["t"] == "TemplateData"]
    assert [res["source"][d["s"][0]:d["s"][1]] for d in datas] == ["ab ", " cd"]


def _js_slice(text: str, a: int, b: int) -> str:
    """What JavaScript's text.slice(a, b) gives: places counted in UTF-16 code units."""
    return text.encode("utf-16-le")[2 * a:2 * b].decode("utf-16-le")


async def test_places_are_counted_as_the_board_counts_them(hass: HomeAssistant) -> None:
    """0.36.5 (D24): an emoji before a template is one character to Python and two to JavaScript; the places are the
    board's, so its slice is the very part."""
    env = TemplateEnvironment(hass)
    src = '😀 {{ states("sensor.a") + 1 }} é 🌙 {{ x }}'
    res = tplparse.parse(env, src)
    call = res["tree"]["body"][0]["nodes"][1]["left"]
    assert _js_slice(res["source"], *call["s"]) == 'states("sensor.a")', call["s"]
    last = res["tree"]["body"][0]["nodes"][-1]
    assert _js_slice(res["source"], *last["s"]) == "x"
    assert [_js_slice(res["source"], a, b) for a, b, _ in res["tags"]] == ['{{ states("sensor.a") + 1 }}', "{{ x }}"]
    bad = tplparse.parse(env, "🌙 {{ 1 +* 2 }}")
    assert _js_slice(bad["source"], bad["error"]["at"], bad["error"]["at"] + 1) == "*", bad["error"]


async def test_errors_say_where(hass: HomeAssistant) -> None:
    env = TemplateEnvironment(hass)
    res = tplparse.parse(env, "{{ states('x' }}")
    assert not res["ok"] and res["error"]["line"] == 1 and res["error"]["at"] == 14 and "expected ')'" in res["error"]["message"]
    res = tplparse.parse(env, "{% if x %}a")
    assert not res["ok"] and "endif" in res["error"]["message"]
    res = tplparse.parse(env, "{{ 1 +* 2 }}")
    assert not res["ok"] and res["error"]["at"] == 6
    assert not tplparse.parse(env, "x" * (tplparse.MAX_SOURCE + 1))["ok"]
    deep = "{{ " + "(" * 60 + "1" + ")" * 60 + " }}"
    res = tplparse.parse(env, deep)
    assert not res["ok"] and "nested" in res["error"]["message"]


async def test_commands(hass: HomeAssistant, hass_ws_client) -> None:
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "functions_board", {})
    ws = await hass_ws_client(hass)
    await ws.send_json_auto_id({"type": "functions_board/template_parse", "template": "{{ states('sensor.a') | float(0) }}"})
    res = (await ws.receive_json())["result"]
    out = res["tree"]["body"][0]["nodes"][0]
    assert res["ok"] and out["t"] == "Filter" and out["name"] == "float" and out["s"] == [3, 32]
    await ws.send_json_auto_id({"type": "functions_board/template_env"})
    env = (await ws.receive_json())["result"]
    # Home Assistant's own, with what a limited template may use: states isn't, float is
    assert env["globals"]["states"] == {"limited": False} and env["filters"]["float"] == {"limited": True}
    assert "is_state" in env["tests"] and "area_entities" in env["globals"] and "average" in env["filters"]
    assert isinstance(env["version"], str)
