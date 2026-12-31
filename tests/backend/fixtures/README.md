# What older versions wrote, and sent

`commands.json` (0.39.0b11): what the pages of older versions send, by version: every key of every command, and whether it was always there.
`test_older_page.py` has this version's commands take it, and says how to add a version. It is made by that version's own code.

`storage_0_36.json`: every file of the integration's own as 0.36.12 kept them (`.storage/<key>` by key), for an invented
home. `test_upgrade.py` starts the current version on it: everything is read as it was, and stays whole when written
again. When a release changes how a store is kept, the files as the release before wrote them are added here beside
these, never in place of them.

`storage_0_37.json`: the integration's own files as 0.37.2 kept them for the backend tests' Porch home (`fb_home.py`):
a version as its board made one (format 1: no scene, nothing saying who each piece is), a named snapshot as its board
sent one and its integration finished it, and a layout whose Pause list has no identities beside it. Made by running
the 0.37.2 release's own code on that home. `test_upgrade.py` has 0.38 read it, make the old version active and put
the old snapshot back.

`storage_0_38.json`: the same home as 0.38.2 kept it, made by running that release's own commands: a layout with a frame,
a note, a test button and a dismissed quiet automation, a saved check, two versions (Winter, then Summer, the active one),
a named snapshot, two templates dismissed (they were kept in `tplwatch` then), a script deleted with its copy kept, and the
function paused. Registry IDs in it are that run's: `test_upgrade.py` puts the test's own in their place.
