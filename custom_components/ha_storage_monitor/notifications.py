"""Problem notifications out of the box (5.4.6).

Without an automation Storage Monitor creates one Home Assistant notification
when a disk is critically full or an automatic backup has failed, and removes
it when the problem is gone. Optionally the same text goes to notify services
(phones) chosen in the integration options. Each problem is announced once
while it lasts: the memory is kept in its own small Store, so a restart does
not announce the same ongoing problem again. A running backup is neither a
failure nor a recovery, so it changes nothing.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
import logging
import time

from .const import DOMAIN
from .health import DISK_ERROR_PERCENT, FULL_ERROR_DAYS, FULL_WARN_DAYS, used_percent

_LOGGER = logging.getLogger(__name__)

EVENTS = ("disk_critical", "backup_failed", "full_soon")
DEFAULT_EVENTS = {"disk_critical": True, "backup_failed": True, "full_soon": False}
CONF_EVENT = {event: f"notify_{event}" for event in EVENTS}
CONF_FULL_SOON_DAYS = "full_soon_days"
CONF_NOTIFY_SERVICES = "notify_services"
DEFAULT_FULL_SOON_DAYS = FULL_WARN_DAYS
MIN_FULL_SOON_DAYS, MAX_FULL_SOON_DAYS = FULL_ERROR_DAYS + 1, 365
TEST_NOTIFICATION_ID = f"{DOMAIN}_notification_test"
STORE_VERSION = 1

TEXT = {
    "en": {
        "disk_critical": (
            "Disk almost full: {label}",
            "{label} is {percent}% full, {free} free{days}. Free up space now: delete old backups "
            "(Settings → System → Backups), keep less Recorder history or remove media and add-ons you "
            "do not use. This notification disappears by itself when the disk is below {limit}% and not "
            "expected to be full within {error_days_text}."),
        "backup_failed": (
            "Automatic backup failed",
            "The automatic backup started on {attempted} did not finish. Last successful automatic backup: "
            "{completed}. Open Settings → System → Backups to see the error, check free space and the backup "
            "location, then create a backup manually. This notification disappears by itself after the next "
            "successful automatic backup."),
        "full_soon": (
            "Disk filling up: {label}",
            "At the measured growth {label} will be full in about {days_text} ({percent}% used now). "
            "Plan a cleanup: delete old backups, keep less Recorder history or remove media you do not need. "
            "This notification disappears by itself when the estimate is {warn_days_text} or more."),
        "test": (
            "Storage Monitor: test notification",
            "Notifications work. This is where Storage Monitor reports a nearly full disk or a failed "
            "automatic backup."),
        "days": ", expected to be full in about {days_text}",
        "never": "none yet",
    },
    "pl": {
        "disk_critical": (
            "Dysk prawie pełny: {label}",
            "{label} jest zajęty w {percent}%, wolne {free}{days}. Zwolnij miejsce teraz: usuń stare kopie "
            "zapasowe (Ustawienia → System → Kopie zapasowe), przechowuj krótszą historię Recordera albo usuń "
            "nieużywane multimedia i dodatki. To powiadomienie zniknie samo, gdy zajętość spadnie poniżej "
            "{limit}% i dysk nie będzie się zapełniać w ciągu {error_days_text}."),
        "backup_failed": (
            "Automatyczna kopia zapasowa nieudana",
            "Automatyczna kopia zapasowa rozpoczęta {attempted} nie została ukończona. Ostatnia udana "
            "automatyczna kopia: {completed}. Otwórz Ustawienia → System → Kopie zapasowe, aby zobaczyć błąd, "
            "sprawdź wolne miejsce i miejsce zapisu kopii, a potem utwórz kopię ręcznie. To powiadomienie "
            "zniknie samo po następnej udanej automatycznej kopii."),
        "full_soon": (
            "Dysk się zapełnia: {label}",
            "Przy zmierzonym przyroście {label} zapełni się za około {days_text} (teraz zajęte {percent}%). "
            "Zaplanuj porządki: usuń stare kopie zapasowe, przechowuj krótszą historię Recordera albo usuń "
            "niepotrzebne multimedia. To powiadomienie zniknie samo, gdy prognoza wyniesie {warn_days_text} lub więcej."),
        "test": (
            "Storage Monitor: powiadomienie testowe",
            "Powiadomienia działają. Tak Storage Monitor zgłosi prawie pełny dysk albo nieudaną automatyczną "
            "kopię zapasową."),
        "days": ", zapełni się za około {days_text}",
        "never": "jeszcze żadnej",
    },
}


def notification_id(event):
    return f"{DOMAIN}_{event}"


def language(hass):
    return "pl" if str(getattr(hass.config, "language", "") or "").lower().startswith("pl") else "en"


def notification_config(options):
    """Effective settings from the entry options: both problems on out of the box."""
    options = options or {}
    events = {event: options.get(CONF_EVENT[event], DEFAULT_EVENTS[event]) for event in EVENTS}
    events = {event: value if isinstance(value, bool) else DEFAULT_EVENTS[event] for event, value in events.items()}
    days = options.get(CONF_FULL_SOON_DAYS)
    if type(days) is float and days.is_integer():
        days = int(days)
    if type(days) is not int or not MIN_FULL_SOON_DAYS <= days <= MAX_FULL_SOON_DAYS:
        days = DEFAULT_FULL_SOON_DAYS
    services = options.get(CONF_NOTIFY_SERVICES)
    services = sorted({item for item in services if isinstance(item, str) and item}) if isinstance(services, list) else []
    return {"events": events, "full_soon_days": days, "notify_services": services}


def _number(value, lang, digits=1):
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".") if digits else f"{round(value)}"
    return text.replace(".", ",") if lang == "pl" else text


def days_text(value, lang, digits=0):
    """A count of days with its noun in the notification language.

    Polish: 1 dzień, 2 dni, 5 dni, 22 dni, 1,5 dnia (a fraction takes the
    genitive singular). English: 1 day, 2 days, 1.5 days. The number is shown
    as the text shows it, so the noun agrees with the shown value.
    """
    shown = _number(value, lang, digits)
    number = float(shown.replace(",", "."))
    if lang == "pl":
        noun = "dzień" if number == 1 else "dni" if number.is_integer() else "dnia"
    else:
        noun = "day" if number == 1 else "days"
    return f"{shown} {noun}"


def _size(value, lang):
    if not isinstance(value, (int, float)):
        return "?"
    for unit, power in (("TiB", 40), ("GiB", 30), ("MiB", 20)):
        if value >= 2**power:
            return f"{_number(value / 2**power, lang)} {unit}"
    return f"{int(value)} B"


def _when(value, lang):
    if not isinstance(value, str):
        return TEXT[lang]["never"]
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        return TEXT[lang]["never"]
    try:
        from homeassistant.util import dt as dt_util  # noqa: PLC0415

        moment = dt_util.as_local(moment)
    except Exception:  # noqa: BLE001 - outside Home Assistant keep the stored zone
        pass
    return moment.strftime("%Y-%m-%d %H:%M")


def _sources(status, labels):
    """(label, used percent, free bytes, days until full, forecast reason) per bound filesystem."""
    rows = []
    for item in (status or {}).get("sources", []):
        source = item.get("source") or {}
        current = item.get("current")
        forecast = item.get("forecast") or {}
        days = forecast.get("full_in_days")
        rows.append({
            "label": labels.get(source.get("source_uuid")) or source.get("label") or "?",
            "percent": used_percent(current), "free": (current or {}).get("free_bytes"),
            "days": days if isinstance(days, (int, float)) and not isinstance(days, bool) else None,
            "reason": forecast.get("reason"), "measured": bool(current)})
    return rows


def _critical(row):
    return ((row["percent"] is not None and row["percent"] >= DISK_ERROR_PERCENT)
            or (row["days"] is not None and row["days"] < FULL_ERROR_DAYS))


def evaluate(status, backup, labels, full_soon_days):
    """Per event: details while the problem lasts, False when it is gone, None when unknown.

    Unknown (no measurement, Recorder or backup integration missing, a backup
    still running) never clears a notification and never creates one.
    """
    result = {}
    rows = _sources(status, labels) if status is not None else None
    if rows is None or not rows:
        result["disk_critical"] = result["full_soon"] = None
    else:
        critical = [row for row in rows if row["measured"] and _critical(row)]
        if critical:
            worst = max(critical, key=lambda row: (row["percent"] or 0, -(row["days"] or 10**9)))
            result["disk_critical"] = worst
        else:
            result["disk_critical"] = False if all(row["measured"] for row in rows) else None
        soon = [row for row in rows if row["measured"] and row["days"] is not None
                and FULL_ERROR_DAYS <= row["days"] < full_soon_days and not _critical(row)]
        settled = all(row["measured"] and (_critical(row) or row["reason"] == "nonpositive_growth"
                                           or (row["days"] is not None and row["days"] >= full_soon_days))
                      for row in rows)
        result["full_soon"] = min(soon, key=lambda row: row["days"]) if soon else (False if settled else None)
    result["backup_failed"] = _backup_event(backup)
    return result


def _backup_event(backup):
    if not backup or backup.get("available") is not True:
        return None
    attempted, completed = backup.get("last_attempted"), backup.get("last_completed")
    if backup.get("last_attempt_failed") is True:
        return {"attempted": attempted, "completed": completed}
    try:
        running = bool(attempted) and (not completed or
                                       datetime.fromisoformat(attempted) > datetime.fromisoformat(completed))
    except (TypeError, ValueError):
        running = False
    # A backup in progress is not a recovery: the failure stays until one finishes.
    return None if running else False


def texts(event, details, lang, config=None):
    config = config or notification_config({})
    words = TEXT[lang]
    title, message = words[event]
    details = details or {}
    days = details.get("days")
    values = {
        "label": details.get("label", "?"),
        "percent": _number(details["percent"], lang) if isinstance(details.get("percent"), (int, float)) else "?",
        "free": _size(details.get("free"), lang),
        # Whole phrases with the noun: the same placeholders in every language.
        "days_text": days_text(days, lang) if isinstance(days, (int, float)) else "?",
        "limit": DISK_ERROR_PERCENT, "error_days_text": days_text(FULL_ERROR_DAYS, lang),
        "warn_days_text": days_text(config["full_soon_days"], lang),
        "attempted": _when(details.get("attempted"), lang), "completed": _when(details.get("completed"), lang),
    }
    values["days"] = words["days"].format(**values) if isinstance(days, (int, float)) else ""
    return title.format(**values), message.format(**values)


def _clean_memory(data):
    """Stored memory: {"version": 1, "active": {event: {"since": float, "sent": bool}}}."""
    active = {}
    if isinstance(data, dict) and data.get("version") == STORE_VERSION and isinstance(data.get("active"), dict):
        for event, record in data["active"].items():
            if (event in EVENTS and isinstance(record, dict) and isinstance(record.get("sent"), bool)
                    and isinstance(record.get("since"), (int, float)) and not isinstance(record.get("since"), bool)):
                active[event] = {"since": float(record["since"]), "sent": record["sent"]}
    return active


async def async_deliver(hass, title, message, services, persistent_id):
    """HA notification plus each chosen notify service; one failing phone never stops the others."""
    delivered, skipped = [], []
    from homeassistant.components import persistent_notification  # noqa: PLC0415

    persistent_notification.async_create(hass, message, title=title, notification_id=persistent_id)
    delivered.append("persistent_notification")
    for service in services:
        if not hass.services.has_service("notify", service):
            _LOGGER.warning("Storage Monitor: notify.%s is not available; skipped", service)
            skipped.append(f"notify.{service}")
            continue
        try:
            await hass.services.async_call("notify", service, {"title": title, "message": message}, blocking=True)
            delivered.append(f"notify.{service}")
        except Exception as err:  # noqa: BLE001 - one phone must not stop the others
            _LOGGER.warning("Storage Monitor: could not send to notify.%s: %s", service, err)
            skipped.append(f"notify.{service}")
    return {"delivered": delivered, "skipped": skipped}


async def async_send_test(hass, config):
    title, message = TEXT[language(hass)]["test"]
    return await async_deliver(hass, title, message, config["notify_services"], TEST_NOTIFICATION_ID)


class ProblemNotifier:
    """Announces problems once while they last; one evaluation at a time."""

    def __init__(self, hass, store, options, *, clock=time.time):
        self.hass, self._store, self._clock = hass, store, clock
        self.config = notification_config(options)
        self._active = {}
        self._lock = asyncio.Lock()
        self._task = None
        self._again = False
        self._source = None

    async def async_load(self):
        try:
            data = await self._store.async_load()
        except Exception:  # noqa: BLE001 - worst case one problem is announced again
            _LOGGER.warning("Storage Monitor: notification memory unreadable; starting empty")
            data = None
        self._active = _clean_memory(data)

    def schedule(self, source):
        """Coordinator listener: source() returns (status, backup, labels)."""
        self._source = source
        if self._task is not None and not self._task.done():
            self._again = True
            return
        self._task = self.hass.async_create_task(self._run(), f"{DOMAIN}_notifications")

    async def _run(self):
        while True:
            self._again = False
            try:
                await self.async_evaluate(*self._source())
            except Exception:  # noqa: BLE001 - a notification must never break measuring
                _LOGGER.exception("Storage Monitor notification check failed")
            if not self._again:
                return

    async def async_stop(self):
        task = self._task
        if task is not None and not task.done():
            task.cancel()
            try:
                await task
            except BaseException:  # noqa: BLE001 - cancelled on unload
                pass

    async def async_evaluate(self, status, backup, labels):
        async with self._lock:
            events = evaluate(status, backup, labels, self.config["full_soon_days"])
            before = {event: dict(record) for event, record in self._active.items()}
            to_send = []
            for event in EVENTS:
                details, enabled = events.get(event), self.config["events"][event]
                record = self._active.get(event)
                if details is False:
                    if record is not None:
                        self._dismiss(event)
                        self._active.pop(event)
                    continue
                if not enabled:
                    self._dismiss(event)
                if details is None:
                    continue
                if record is None:
                    record = self._active[event] = {"since": float(self._clock()), "sent": False}
                if enabled and not record["sent"]:
                    record["sent"] = True
                    to_send.append((event, details))
            if self._active != before:
                await self._store.async_save({"version": STORE_VERSION, "active": self._active})
            lang = language(self.hass)
            for event, details in to_send:
                title, message = texts(event, details, lang, self.config)
                await async_deliver(self.hass, title, message, self.config["notify_services"], notification_id(event))

    def _dismiss(self, event):
        from homeassistant.components import persistent_notification  # noqa: PLC0415

        persistent_notification.async_dismiss(self.hass, notification_id(event))

    @property
    def active(self):
        return {event: dict(record) for event, record in self._active.items()}
