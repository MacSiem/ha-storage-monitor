"""Filesystem reads that cannot hold up Home Assistant.

A network disk that stopped answering blocks its reading thread for as long as
the system waits. The caller gives up after a few seconds, and no second thread
starts for the same disk until the first one returns, also after a reload.
"""
from __future__ import annotations

import asyncio

from .const import DOMAIN
from .filesystem import SourceUnavailable

READ_TIMEOUT = 10
_PENDING = f"{DOMAIN}_pending_reads"


def _finished(pending, key, future):
    if key in pending and pending[key][0] is future:
        del pending[key]
    if not future.cancelled():
        future.exception()  # nobody may be waiting any more


async def async_read(hass, key, target, *args, stopped=None):
    """Run target in the executor; SourceUnavailable when it does not answer in time."""
    pending = hass.data.setdefault(_PENDING, {})
    clock = asyncio.get_running_loop().time
    if key in pending:
        # Usually the last read before a reload, over in a moment; a hung one is not waited for again.
        earlier, started = pending[key]
        if (left := started + READ_TIMEOUT - clock()) > 0:
            await asyncio.wait({earlier}, timeout=left)
        if not earlier.done():
            raise SourceUnavailable("source_read_pending")
        pending.pop(key, None)
    future = asyncio.ensure_future(hass.async_add_executor_job(target, *args))
    pending[key] = (future, clock())
    future.add_done_callback(lambda done: _finished(pending, key, done))
    waiting = {future}
    stop = asyncio.ensure_future(stopped.wait()) if stopped is not None else None
    if stop is not None:
        waiting.add(stop)
    try:
        # asyncio.wait leaves the read running on a timeout and on a cancellation.
        await asyncio.wait(waiting, timeout=READ_TIMEOUT, return_when=asyncio.FIRST_COMPLETED)
    finally:
        if stop is not None:
            stop.cancel()
    if not future.done():
        raise SourceUnavailable("source_read_timeout")
    return future.result()
