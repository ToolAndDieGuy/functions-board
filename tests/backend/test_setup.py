"""Config flow, options, panel, static file and unload."""

from __future__ import annotations

from pathlib import Path

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.setup import async_setup_component

from pytest_homeassistant.common import MockConfigEntry

DOMAIN = "functions_board"


async def _setup(hass: HomeAssistant, options: dict | None = None) -> MockConfigEntry:
    assert await async_setup_component(hass, "http", {})
    entry = MockConfigEntry(domain=DOMAIN, title="Functions Board", data={}, options=options or {})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def test_config_flow_creates_one_entry(hass: HomeAssistant) -> None:
    """One click creates the entry; a second flow aborts."""
    assert await async_setup_component(hass, "http", {})
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    again = await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})
    assert again["type"] is FlowResultType.ABORT
    assert again["reason"] == "single_instance_allowed"


async def test_panel_registered_with_hashed_url_and_removed_on_unload(hass: HomeAssistant) -> None:
    """The sidebar page is admin-only, its file address carries a content hash, and unload removes it."""
    entry = await _setup(hass)
    panels = hass.data["frontend_panels"]
    assert "functions" in panels
    panel = panels["functions"]
    assert panel.require_admin is True
    url = panel.config["_panel_custom"]["module_url"]
    assert url.startswith("/functions_board_static_v/") and url.endswith("/functions-board.js")
    digest = url.split("/")[2]
    assert len(digest) == 8 and all(c in "0123456789abcdef" for c in digest)
    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.NOT_LOADED
    assert "functions" not in hass.data.get("frontend_panels", {})


async def test_options_set_mode_and_card_in_place(hass: HomeAssistant) -> None:
    """Options switch Organise only / Full manager and the dashboard card without reloading the page."""
    entry = await _setup(hass)
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    board = hass.data[DATA_KEY]
    assert board.mode == "organise"
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.options.async_configure(result["flow_id"], {"mode": "full", "card": True})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert board.mode == "full"
    assert board.extra_js == board.card_loader_url
    assert board.card_loader_url is not None and board.card_loader_url.startswith("/functions_board_static_v/") and board.card_loader_url.endswith("/card-loader.js")
    assert entry.state is ConfigEntryState.LOADED
    result = await hass.config_entries.options.async_init(entry.entry_id)
    await hass.config_entries.options.async_configure(result["flow_id"], {"mode": "organise", "card": False})
    await hass.async_block_till_done()
    assert board.mode == "organise"
    assert board.extra_js is None


async def test_static_file_served(hass: HomeAssistant, hass_client) -> None:
    """The board file is served, as JavaScript, cacheable."""
    await _setup(hass)
    panel = hass.data["frontend_panels"]["functions"]
    client = await hass_client()
    resp = await client.get(panel.config["_panel_custom"]["module_url"])
    assert resp.status == 200
    assert "javascript" in resp.headers["Content-Type"]
    assert "max-age" in resp.headers.get("Cache-Control", "")
    assert "customElements.define" in await resp.text()
    compat_resp = await client.get("/functions_board_static/functions-board.js")
    assert compat_resp.status == 200
    assert "javascript" in compat_resp.headers["Content-Type"]
    from custom_components.functions_board import DATA_KEY  # noqa: PLC0415

    loader_resp = await client.get(hass.data[DATA_KEY].card_loader_url)
    assert loader_resp.status == 200
    assert "javascript" in loader_resp.headers["Content-Type"]
    loader_text = await loader_resp.text()
    assert len(loader_text.encode("utf-8")) < 4096 and "is_admin" in loader_text


async def test_static_files_sent_gzipped(hass: HomeAssistant, hass_client) -> None:
    """0.37.1b3: the page's modules go out gzipped to a browser that accepts it (2.9 MB as they are), and as they are
    to one that doesn't."""
    import gzip  # noqa: PLC0415

    import shutil  # noqa: PLC0415

    import custom_components.functions_board as fb  # noqa: PLC0415

    # (a copy left by an earlier run would already have them)
    shutil.rmtree(hass.config.cache_path(fb.DOMAIN), ignore_errors=True)
    await _setup(hass)
    client = await hass_client()
    base = hass.data[fb.DATA_KEY].module_url.rsplit("/", 1)[0]
    plain = (fb.FRONTEND_DIR / "lib" / "i18n.js").read_bytes()
    zipped = await client.get(base + "/lib/i18n.js", headers={"Accept-Encoding": "gzip"}, auto_decompress=False)
    assert zipped.status == 200 and zipped.headers.get("Content-Encoding") == "gzip"
    body = await zipped.read()
    assert len(body) < len(plain) / 2 and gzip.decompress(body) == plain
    assert "javascript" in zipped.headers["Content-Type"]
    as_is = await client.get(base + "/lib/i18n.js", headers={"Accept-Encoding": "identity"})
    assert as_is.status == 200 and "Content-Encoding" not in as_is.headers and await as_is.read() == plain
    # every module has its copy, and nothing else gets one
    copy = Path(hass.config.cache_path(fb.DOMAIN)) / base.rsplit("/", 1)[1]
    mods = [p for p in copy.rglob("*.js")]
    assert mods and all(p.with_name(p.name + ".gz").is_file() for p in mods)
    assert not list(copy.rglob("*.gz.gz"))


async def test_static_served_from_its_snapshot_until_restart(hass: HomeAssistant, hass_client, tmp_path, monkeypatch) -> None:
    """0.16.2: files replaced on disk (a HACS update before the restart) don't change what the old address serves.

    A page holding the old digest gets every module as it was, never new ones beside its cached old ones; a reload
    of the integration serves the new files under a new digest, and the old one still answers.
    """
    import shutil  # noqa: PLC0415

    import custom_components.functions_board as fb  # noqa: PLC0415

    src = tmp_path / "frontend"
    shutil.copytree(fb.FRONTEND_DIR, src)
    monkeypatch.setattr(fb, "FRONTEND_DIR", src)
    entry = await _setup(hass)
    # as Home Assistant's own server does (http/server.py start): its router stays open to integrations set up later
    hass.http.app._router.freeze = lambda: None  # noqa: SLF001
    client = await hass_client()
    old = hass.data[fb.DATA_KEY].module_url
    base = old.rsplit("/", 1)[0]
    lib0 = await (await client.get(base + "/lib/i18n.js")).read()
    (src / "lib" / "i18n.js").write_text("// replaced by an update\n")
    (src / "functions-board.js").write_text("// replaced by an update\n")
    resp = await client.get(old)
    assert resp.status == 200 and "customElements.define" in await resp.text()
    assert "max-age" in resp.headers.get("Cache-Control", "")
    assert await (await client.get(base + "/lib/i18n.js")).read() == lib0
    assert (await client.get(base + "/lib/nothing.js")).status == 404
    assert (await client.get(base + "/../__init__.py")).status == 404
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    new = hass.data[fb.DATA_KEY].module_url
    assert new != old
    assert (await (await client.get(new)).text()) == "// replaced by an update\n"
    assert "customElements.define" in await (await client.get(old)).text()
    # the copies live in Home Assistant's cache folder (not in backups), one per digest this run serves
    assert sorted(x.name for x in (Path(hass.config.cache_path(DOMAIN))).iterdir()) == sorted([old.split("/")[2], new.split("/")[2]])


async def test_old_check_repairs_cleared_on_start(hass: HomeAssistant) -> None:
    """0.16.1: the Repairs 0.16.0's check simulator raised are taken away when the integration starts; others stay."""
    from homeassistant.helpers import issue_registry as ir

    for domain, iid in ((DOMAIN, "check_failed_lbl_chk1"), (DOMAIN, "check_failed_other_chk2"), (DOMAIN, "something_else"), ("other", "check_failed_x")):
        ir.async_create_issue(hass, domain, iid, is_fixable=False, severity=ir.IssueSeverity.WARNING, translation_key="x")
    await _setup(hass)
    left = set(ir.async_get(hass).issues)
    assert (DOMAIN, "check_failed_lbl_chk1") not in left and (DOMAIN, "check_failed_other_chk2") not in left
    assert (DOMAIN, "something_else") in left and ("other", "check_failed_x") in left
