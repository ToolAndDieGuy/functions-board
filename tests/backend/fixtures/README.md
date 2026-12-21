# Storage as older versions wrote it

`storage_0_36.json`: every file of the integration's own as 0.36.12 kept them (`.storage/<key>` by key), for an invented
home. `test_upgrade.py` starts the current version on it: everything is read as it was, and stays whole when written
again. When a release changes how a store is kept, the files as the release before wrote them are added here beside
these, never in place of them.

`storage_0_37.json`: the integration's own files as 0.37.2 kept them for the backend tests' Porch home (`fb_home.py`):
a version as its board made one (format 1: no scene, nothing saying who each piece is), a named snapshot as its board
sent one and its integration finished it, and a layout whose Pause list has no identities beside it. Made by running
the 0.37.2 release's own code on that home. `test_upgrade.py` has 0.38 read it, make the old version active and put
the old snapshot back.
