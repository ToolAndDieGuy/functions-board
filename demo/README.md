# The demo

A website that shows Functions Board on an invented home, in the visitor's own browser:
<https://toolanddieguy.github.io/functions-board/>. Nothing here is part of the integration: a home is sent only
`custom_components/functions_board`.

It isn't a recording, and it has no stand-in for Home Assistant. Home Assistant's own core runs in the page, on
[Pyodide](https://pyodide.org) (Python built for web pages), with the integration set up on it as at home; its own
frontend shows it; and the sandbox is played by the integration's own `bench/`, in a worker of its own. So what the
board does there is what it does, and a change to the board needs nothing done here.

## What is where

| | |
|---|---|
| `home.js` | makes the home: the reference home's everyday functions (`tests/reference/home.js`), without what is there only to have every kind of trigger |
| `devices/home_devices/` | its devices: an integration whose lamps, locks and thermostats do as they are told |
| `py/past.py` | three weeks lived in it on a clock that runs ahead, so that History, Home and Versions have something to show; and versions, edits, rules and checks made on the way |
| `py/life.py` | what the two people in it do all day, in those weeks and while a visitor looks |
| `py/page.py` | the home in the page: its past moved to end at the visit, then started |
| `py/house.py` | Home Assistant's core with no threads, no server and no sockets: the ways into it |
| `py/shims.py` | what a page's Python lacks, added from outside. **No file of Home Assistant's is changed** |
| `py/bench.py` | the sandbox's side |
| `web/` | the page: the start, the two workers (`core.js`, `bench.js`), the service worker that answers what Home Assistant's frontend asks of its server (`sw.js`), and what makes that frontend talk to the page (`ha/`) |
| `build.py` | packs all of it |
| `check.js` | opens the built website in Chromium, wide and as a phone, and tries it |
| `licenses/` | licenses that don't come with what they are for |

## Building and trying it

```sh
sh tests/setup.sh backend                       # once: Home Assistant and its frontend, in venv314
sh demo/pyodide.sh ../pyodide                   # once: Pyodide's distribution (340 MB), checked against its checksum
venv314/bin/python demo/build.py ../demo-site ../pyodide/pyodide --home ../demo-home
node demo/check.js ../demo-site ../demo-shots   # tries it; the pictures are for looking at
```

The three weeks take about four minutes. `--home` keeps them, so that a second build takes about twenty seconds;
delete that folder after changing `home.js`, the devices, `life.py` or `past.py`. The website is about 125 MB, of
which a visit downloads about 40 (the browser keeps it for the next).

## Publishing it

`.github/workflows/demo.yml` builds it, tries it and puts it on GitHub Pages: after a change on `main` to the board or
the demo, by hand, and on the first of each month (its past ends on the day it was built, so its seasons follow the
visitor's). A pull request that changes the demo builds and tries it, and publishes nothing. The repository's
**Settings → Pages → Source** has to be **GitHub Actions**.

## Things to know

- **The clock.** The past ends on a Monday at midnight UTC, and the home's storage is kept for every hour of its last
  week (`home/at/`). A visit takes the hour of its own weekday, cuts the recorder there, moves every time in it to now
  and to the visitor's time zone, and plays on from there. `check.js` holds that nothing in History is later than now.
- **One thread.** A page's Python has none to spare: what Home Assistant gives to an executor, and its recorder's
  thread, run in turns on the loop (`house.py`).
- **A new Home Assistant** is taken in by the next build. A library it has begun to import, and that isn't here, is
  found by `build.py` and stood in for; one that is really used has to go on `PACKAGES` or `PYODIDE` there. When the
  home doesn't start any more, `check.js` prints what the page said.
- **A new Pyodide** has to have the Python that Home Assistant needs: change its version and checksum in
  `pyodide.sh`.
- **Licenses.** The website carries Home Assistant's core and frontend, so it carries their license (Apache 2.0), and
  those of every package with it (`licenses/` on the website, linked from its About page). A file of theirs changed
  here would have to say so; none is.
