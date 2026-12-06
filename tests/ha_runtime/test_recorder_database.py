"""Recorder database size inside a real Home Assistant core with an in-memory Recorder."""
from __future__ import annotations

import pytest

from homeassistant.setup import async_setup_component

from test_ha_integration import _create_entry, _no_paths, disk  # noqa: F401 - fixture


@pytest.fixture(autouse=True)
def mock_recorder_before_hass(async_test_recorder):
    """The Recorder database URL is prepared before hass starts."""


async def test_database_size_is_measured_from_the_recorder(recorder_mock, hass, disk):
    """S1: the Recorder database size was never measured ("Not measured")."""
    assert await async_setup_component(hass, "lovelace", {})
    entry = await _create_entry(hass, mountpoints=["/config"])
    await hass.async_block_till_done()
    state = hass.states.get("sensor.storage_monitor_database_size")
    assert state.state not in ("unknown", "unavailable"), state
    assert float(state.state) > 0
    assert state.attributes["unit_of_measurement"] == "MiB"
    assert state.attributes["engine"] == "sqlite" and state.attributes["reason"] is None
    expected = await recorder_mock.async_add_executor_job(_sqlite_bytes, recorder_mock)
    assert abs(float(state.state) - expected / 2**20) < 0.06
    assert _no_paths(dict(state.attributes))
    assert await hass.config_entries.async_unload(entry.entry_id)


def _sqlite_bytes(instance):
    from sqlalchemy import text
    session = instance.get_session()
    try:
        return session.execute(text("SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()")).scalar()
    finally:
        session.close()
