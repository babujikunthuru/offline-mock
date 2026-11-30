import pytest


def pytest_addoption(parser):
    parser.addoption(
        "--runmodels",
        action="store_true",
        default=False,
        help="Run tests that require downloaded model files.",
    )


def pytest_collection_modifyitems(config, items):
    if config.getoption("--runmodels"):
        return
    skip_models = pytest.mark.skip(
        reason="requires downloaded model files; run with --runmodels",
    )
    for item in items:
        if "models" in item.keywords:
            item.add_marker(skip_models)
