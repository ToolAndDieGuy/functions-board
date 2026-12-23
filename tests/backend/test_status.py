"""(0.38.0rc11) The Status entity's rule, held to the table the board's is held to (tests/shared/status.json)."""

import json
from pathlib import Path

import pytest

from custom_components.functions_board.entities import status_of

CASES = json.loads((Path(__file__).parents[1] / "shared" / "status.json").read_text())["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_where_automations_stand(case) -> None:
    assert status_of(case["now"], case["ref"], case["held"]) == case["status"]
