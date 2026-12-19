# Storage as older versions wrote it

`storage_0_36.json`: every file of the integration's own as 0.36.12 kept them (`.storage/<key>` by key), for an invented
home. `test_upgrade.py` starts the current version on it: everything is read as it was, and stays whole when written
again. When a release changes how a store is kept, the files as the release before wrote them are added here beside
these, never in place of them.
