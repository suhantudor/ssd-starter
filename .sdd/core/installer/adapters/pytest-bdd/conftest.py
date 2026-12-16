import pytest


@pytest.fixture
def sdd_context():
    """Shared per-scenario mutable context for pytest-bdd steps."""
    return {"response": None, "payload": None}
