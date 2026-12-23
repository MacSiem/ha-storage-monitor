"""Problem notifications out of the box (5.4.6; every disk on its own since 5.4.7).

Without an automation Storage Monitor creates a Home Assistant notification
when a disk is critically full or an automatic backup has failed, and removes
it when the problem is gone. Optionally the same text goes to notify services
(phones) chosen in the integration options.

Each problem (an event of one disk, or the backup) has its own record in a
small Store: phones are told once while it lasts, a phone that could not be
reached is tried again on its own, and a problem that outlives a restart comes
back in Home Assistant without phones, unless the user closed its notification.
A missing reading or estimate is "unknown", never "repaired". A problem ends
only past a margin, so values around the limit do not ring again and again.
"""
from __future__ import annotations

import asyncio
from collections import Counter, deque
import copy
from datetime import datetime
import json
import logging
import time

from .const import DOMAIN
from .health import DISK_ERROR_PERCENT, FULL_ERROR_DAYS, FULL_WARN_DAYS, round_down, used_percent
from .persistence import read_payload, set_aside

_LOGGER = logging.getLogger(__name__)

EVENTS = ("disk_critical", "backup_failed", "full_soon")
DEFAULT_EVENTS = {"disk_critical": True, "backup_failed": True, "full_soon": False}
CONF_EVENT = {event: f"notify_{event}" for event in EVENTS}
CONF_FULL_SOON_DAYS = "full_soon_days"
CONF_NOTIFY_SERVICES = "notify_services"
DEFAULT_FULL_SOON_DAYS = FULL_WARN_DAYS
MIN_FULL_SOON_DAYS, MAX_FULL_SOON_DAYS = FULL_ERROR_DAYS + 1, 365
TEST_NOTIFICATION_ID = f"{DOMAIN}_notification_test"
# 2: one record per event and disk; 1 (5.4.6) had one per event and is read once.
STORE_VERSION = 2
# A problem starts at the limit and ends only past these margins.
DISK_CLEAR_PERCENT = DISK_ERROR_PERCENT - 2
CLEAR_DAYS_MARGIN = 3
# A phone that answered with an error is tried again after these seconds, and
# then no more for this problem, until its service goes away and comes back.
RETRY_AFTER = (300, 900, 3600)
SEND_TIMEOUT = 30
# A memory that did not reach the disk is saved again after this many seconds;
# an unload waits for its last save no longer than SAVE_TIMEOUT.
SAVE_AGAIN_AFTER = 300
SAVE_TIMEOUT = 10
# hass.data: our notifications on screen, {key: (title, message)}. Outlives a
# reload, not a restart, as Home Assistant's notifications do.
SHOWN = f"{DOMAIN}_notifications_shown"
# hass.data: messages on their way to a phone, {(key, service, since): task}. A
# reload does not interrupt them: the next run takes over the result.
SENDING = f"{DOMAIN}_notifications_sending"

# hass.data: the notification memory as it is now, in the form of the Store. A
# reload reads it first: on a full disk the Store may hold an older one.
MEMORY = f"{DOMAIN}_notifications_memory"
# hass.data: what this Home Assistant process knows, {store key: ...}. "contents": what our
# writes may have left in the file, the latest last; anything else in it was put there by
# someone else, for example restored from a backup. "clear": problems that were seen as
# gone. "unsure": problems found by a run without a memory, so they may be older.
OWN = f"{DOMAIN}_notifications_own"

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
            "At the measured growth {label} will be full {in_days} ({percent}% used now). "
            "Plan a cleanup: delete old backups, keep less Recorder history or remove media you do not need. "
            "This notification disappears by itself when the estimate is {warn_days_text} or more."),
        "test": (
            "Storage Monitor: test notification",
            "Notifications work. This is where Storage Monitor reports a nearly full disk or a failed "
            "automatic backup."),
        "days": ", expected to be full {in_days}",
        "days_last": " (no new estimate at the moment; at the last measured growth full {in_days})",
        "in_days": "in about {days_text}",
        "now": "any moment",
        "never": "none yet",
        "disk": "disk",
    },
    "pl": {
        "disk_critical": (
            "Dysk prawie pełny: {label}",
            "{label} jest zajęty w {percent}%, wolne {free}{days}. Zwolnij miejsce teraz: usuń stare kopie "
            "zapasowe (w menu Ustawienia → System → Kopie zapasowe), przechowuj krótszą historię Recordera albo usuń "
            "nieużywane multimedia i dodatki. To powiadomienie zniknie samo, gdy zajętość spadnie poniżej "
            "{limit}% i dysk nie będzie się zapełniać w ciągu {error_days_text}."),
        "backup_failed": (
            "Automatyczna kopia zapasowa nieudana",
            "Automatyczna kopia zapasowa rozpoczęta {attempted} nie została ukończona. Ostatnia udana "
            "automatyczna kopia: {completed}. W menu Ustawienia → System → Kopie zapasowe zobacz błąd, "
            "sprawdź wolne miejsce i miejsce zapisu kopii, a potem utwórz kopię ręcznie. To powiadomienie "
            "zniknie samo po następnej udanej automatycznej kopii."),
        "full_soon": (
            "Dysk się zapełnia: {label}",
            "Przy zmierzonym przyroście {label} zapełni się {in_days} (teraz zajęte {percent}%). "
            "Zaplanuj porządki: usuń stare kopie zapasowe, przechowuj krótszą historię Recordera albo usuń "
            "niepotrzebne multimedia. To powiadomienie zniknie samo, gdy prognoza wyniesie {warn_days_text} lub więcej."),
        "test": (
            "Storage Monitor: powiadomienie testowe",
            "Powiadomienia działają. Tak Storage Monitor zgłosi prawie pełny dysk albo nieudaną automatyczną "
            "kopię zapasową."),
        "days": ", zapełni się {in_days}",
        "days_last": " (teraz brak nowej prognozy; przy ostatnim zmierzonym przyroście zapełni się {in_days})",
        "in_days": "za około {days_text}",
        "now": "lada chwila",
        "never": "jeszcze żadnej",
        "disk": "dysk",
    },
}


def problem_key(event, source_uuid=None):
    return f"{event}:{source_uuid}" if source_uuid else event


def notification_id(key):
    return f"{DOMAIN}_{key.replace(':', '_')}"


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

    Rounded down, so 29.7 days (below the 30-day limit) never reads "30 days";
    below one day one decimal is kept.
    Polish: 1 dzień, 2 dni, 5 dni, 22 dni, 1,5 dnia (a fraction takes the
    genitive singular). English: 1 day, 2 days, 1.5 days. The number is shown
    as the text shows it, so the noun agrees with the shown value.
    """
    digits = digits or (1 if 0 < value < 1 else 0)
    shown = _number(round_down(value, digits), lang, digits)
    number = float(shown.replace(",", "."))
    if lang == "pl":
        noun = "dzień" if number == 1 else "dni" if number.is_integer() else "dnia"
    else:
        noun = "day" if number == 1 else "days"
    return f"{shown} {noun}"


def _size(value, lang):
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


def _rows(status, labels):
    """One row per bound filesystem, in the order of the status."""
    rows = []
    for item in (status or {}).get("sources", []):
        source = item.get("source") or {}
        current = item.get("current")
        forecast = item.get("forecast") or {}
        days = forecast.get("full_in_days")
        rows.append({
            "uuid": source.get("source_uuid"),
            "label": labels.get(source.get("source_uuid")) or source.get("label"),
            "percent": used_percent(current), "free": (current or {}).get("free_bytes"),
            "days": days if isinstance(days, (int, float)) and not isinstance(days, bool) else None,
            "reason": forecast.get("reason")})
    return rows


def _held(record):
    return set((record or {}).get("causes") or ())


def _details(row, causes, record):
    details = {"label": row["label"], "percent": row["percent"], "free": row["free"], "days": row["days"]}
    if row["days"] is None and "days" in causes:
        # Still a problem because of an estimate that is unknown now: say the last one.
        details["last_days"], details["last_free"] = _last_estimate(record)
        details["projected"] = _projected_days(row, record)
    return {**details, "causes": sorted(causes)}


def _last_estimate(record):
    """(days until full, free bytes at that time) of the last known estimate."""
    last = (record or {}).get("details") or {}
    names = ("days", "free") if _is_number(last.get("days")) else ("last_days", "last_free")
    return tuple(last.get(name) if _is_number(last.get(name)) else None for name in names)


def _projected_days(row, record):
    """The last estimate at the same growth with the space that is free now.

    A bigger disk or a clean-up ends the problem although the new estimate
    needs a day of samples. None: nothing to calculate from.
    """
    days, free = _last_estimate(record)
    if days is None or free is None or not _is_number(row["free"]):
        return None
    if free <= 0:
        return float("inf") if row["free"] > 0 else 0
    return days * row["free"] / free


def _days_hold(row, record, limit):
    """The estimate is below the limit, or was and has not passed the margin since."""
    held = "days" in _held(record)
    if row["days"] is not None:
        return row["days"] < (limit + CLEAR_DAYS_MARGIN if held else limit)
    if not held or row["reason"] == "nonpositive_growth":
        return False
    days = _projected_days(row, record)
    return days is None or days < limit + CLEAR_DAYS_MARGIN


def _critical(row, record):
    held, causes = _held(record), set()
    if row["percent"] >= (DISK_CLEAR_PERCENT if "percent" in held else DISK_ERROR_PERCENT):
        causes.add("percent")
    if _days_hold(row, record, FULL_ERROR_DAYS):
        causes.add("days")
    return _details(row, causes, record) if causes else False


def evaluate(status, backup, labels, full_soon_days, records=None, critical_on=True):
    """Per problem key: details while it lasts, False when it is gone, None when unknown.

    Unknown (no measurement, Recorder or backup integration missing, a backup
    still running) never clears a notification and never creates one. records
    are the known problems: a lasting one ends only past the margins, and an
    unknown estimate alone does not end it. The early warning is "covered" while
    the critical notification shows the disk, so only when that one is switched on.
    """
    records, result = records or {}, {}
    # The fullest disk first: it also takes over the 5.4.6 record without a disk.
    for row in sorted(_rows(status, labels), key=lambda item: -(item["percent"] or 0)):
        critical_key, soon_key = problem_key("disk_critical", row["uuid"]), problem_key("full_soon", row["uuid"])
        if row["percent"] is None:
            result[critical_key] = result[soon_key] = None
            continue
        critical = result[critical_key] = _critical(row, records.get(critical_key))
        record = records.get(soon_key)
        if _days_hold(row, record, full_soon_days):
            result[soon_key] = {**_details(row, {"days"}, record), "covered": bool(critical) and critical_on}
        elif row["days"] is not None or row["reason"] == "nonpositive_growth" or record or critical:
            result[soon_key] = False
        else:
            result[soon_key] = None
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
    """(title, message), or None while a value the message needs is not known."""
    config = config or notification_config({})
    words = TEXT[lang]
    title, message = words[event]
    details = details or {}
    days = details.get("days")
    last_days = details.get("last_days")
    shown_days = days if _is_number(days) else last_days
    if not _is_number(days) and _is_number(details.get("projected")):
        shown_days = details["projected"]
    if event != "backup_failed" and not (_is_number(details.get("percent")) and _is_number(details.get("free"))):
        return None
    if event == "full_soon" and not _is_number(shown_days):
        return None
    values = {
        "label": details.get("label") or words["disk"],
        "percent": _number(details.get("percent") or 0, lang),
        "free": _size(details.get("free") or 0, lang),
        # Whole phrases with the noun: the same placeholders in every language.
        "days_text": days_text(shown_days, lang) if _is_number(shown_days) else "",
        # The values at which the notification really goes.
        "limit": DISK_CLEAR_PERCENT, "error_days_text": days_text(FULL_ERROR_DAYS + CLEAR_DAYS_MARGIN, lang),
        "warn_days_text": days_text(config["full_soon_days"] + CLEAR_DAYS_MARGIN, lang),
        "attempted": _when(details.get("attempted"), lang), "completed": _when(details.get("completed"), lang),
    }
    # Below a tenth of a day the number would read 0.
    values["in_days"] = words["now"] if _is_number(shown_days) and shown_days < 0.1 else words["in_days"].format(**values)
    phrase = None if values["free"] == "0 B" else "days" if _is_number(days) else "days_last" if _is_number(last_days) else None
    values["days"] = words[phrase].format(**values) if phrase else ""
    return title.format(**values), message.format(**values)


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _clean_pending(value):
    result = {}
    for service, state in (value.items() if isinstance(value, dict) else ()):
        if isinstance(service, str) and isinstance(state, dict):
            failures, at = state.get("failures"), state.get("at")
            result[service] = {"failures": failures if type(failures) is int and failures >= 0 else 0,
                               "at": float(at) if _is_number(at) else None}
    return result


def _clean_memory(data):
    """(records, 5.4.6 events announced without a disk) from the stored memory.

    Record: since, dismissed (closed by the user), covered (a more serious
    notification shows this disk), causes, details (last known values) and
    pending ({notify service: failures and the time of the next try}).
    """
    records, legacy = {}, {}
    active = data.get("active") if isinstance(data, dict) else None
    if not isinstance(active, dict):
        return records, legacy
    if data.get("version") == STORE_VERSION and isinstance(data.get("legacy"), dict):
        legacy = {event: float(since) for event, since in data["legacy"].items() if event in EVENTS and _is_number(since)}
    for key, record in active.items():
        if not isinstance(key, str) or not isinstance(record, dict) or not _is_number(record.get("since")):
            continue
        event = key.split(":", 1)[0]
        if event not in EVENTS:
            continue
        if data.get("version") == 1 and key == event and record.get("sent") is True:
            legacy[event] = float(record["since"])
        elif data.get("version") == STORE_VERSION:
            causes = record.get("causes")
            details = record.get("details")
            records[key] = {
                "since": float(record["since"]), "dismissed": record.get("dismissed") is True,
                "covered": record.get("covered") is True,
                "causes": [item for item in causes if item in ("percent", "days")] if isinstance(causes, list) else [],
                "details": details if isinstance(details, dict) else None,
                "pending": _clean_pending(record.get("pending"))}
    return records, legacy


def _known_record(version, key, record):
    if not isinstance(record, dict) or not _is_number(record.get("since")):
        return False
    return key in EVENTS and isinstance(record.get("sent"), bool) if version == 1 else key.split(":", 1)[0] in EVENTS


def _read_memory(path, key):
    """(data or None, why the file cannot be used or None); both when only some of its records are damaged."""
    data, reason = read_payload(path, key)
    if data is None:
        return None, reason
    version, active = data.get("version"), data.get("active")
    if type(version) is not int or version not in (1, STORE_VERSION) or not isinstance(active, dict):
        return None, "its content is not known to this version"
    if not all(_known_record(version, name, record) for name, record in active.items()):
        return data, "some of its records are damaged"
    return data, None


def _shown(hass):
    return hass.data.setdefault(SHOWN, {})


def _persistent():
    from homeassistant.components import persistent_notification  # noqa: PLC0415

    return persistent_notification


def _take_down(hass, key):
    # The mark goes first: our own removal is not the user closing it.
    if _shown(hass).pop(key, None) is not None:
        _persistent().async_dismiss(hass, notification_id(key))


def async_forget(hass):
    """Removed: an integration added again starts with an empty memory."""
    hass.data.pop(MEMORY, None)
    hass.data.pop(OWN, None)


def async_withdraw(hass):
    """Disabled or removed: nothing measures any more, so nothing stays on screen."""
    for key in list(_shown(hass)):
        _take_down(hass, key)


async def async_deliver(hass, title, message, services, persistent_id):
    """HA notification plus each chosen notify service; a phone that fails or never answers does not stop the others."""
    from homeassistant.components import persistent_notification  # noqa: PLC0415

    persistent_notification.async_create(hass, message, title=title, notification_id=persistent_id)

    async def _one(service):
        if not hass.services.has_service("notify", service):
            _LOGGER.warning("Storage Monitor: notify.%s is not available; skipped", service)
            return False
        try:
            async with asyncio.timeout(SEND_TIMEOUT):
                await hass.services.async_call("notify", service, {"title": title, "message": message}, blocking=True)
        except Exception as err:  # noqa: BLE001 - one phone must not stop the others
            _LOGGER.warning("Storage Monitor: could not send to notify.%s: %s", service, str(err) or type(err).__name__)
            return False
        return True

    taken = await asyncio.gather(*(_one(service) for service in services))
    return {"delivered": ["persistent_notification", *(f"notify.{s}" for s, ok in zip(services, taken) if ok)],
            "skipped": [f"notify.{s}" for s, ok in zip(services, taken) if not ok]}


async def async_send_test(hass, config):
    title, message = TEXT[language(hass)]["test"]
    return await async_deliver(hass, title, message, config["notify_services"], TEST_NOTIFICATION_ID)


class ProblemNotifier:
    """One record per problem; one evaluation at a time."""

    def __init__(self, hass, store, options, *, clock=time.time):
        self.hass, self._store, self._clock = hass, store, clock
        self.config = notification_config(options)
        self._records, self._legacy = {}, {}
        self._lock = asyncio.Lock()
        self._task = None
        self._again = self._stopped = False
        self._unsaved = self._reported_unsaved = False
        # This run has not been able to read the file: {"since": first try, "why": error}.
        self._unread = None
        # Nothing is known yet about earlier problems: the file is the only memory.
        self._blank = True
        # This run started without any memory, so a problem it finds may be an old one.
        self._no_memory = False
        self._saving = asyncio.Lock()
        self._source = None
        self._unsubscribe = []
        self._cancel_retry = None
        self._reported = set()

    async def async_load(self):
        data = self._newest()
        # The run before may have been stopped while saving, so save once more.
        self._unsaved = data is not None
        self._records, self._legacy = _clean_memory(copy.deepcopy(data))
        self._blank = data is None
        async with self._saving:
            await self._check_file()
        if SHOWN not in self.hass.data:
            # Home Assistant started again, so every notify service went away and came back.
            self._forget_failures(lambda _service, state: state["failures"] > len(RETRY_AFTER))
        self._listen()

    async def _check_file(self):
        """Never write over a file somebody else changed: use a restored one, set an unusable one aside.

        Called with the saving lock held. False: the file may not be written now.
        """
        read, writable = await self.hass.async_add_executor_job(self._inspect)
        own = self._own()
        if read is not None and (self._blank or read not in own):
            own.append(read)
            self._take_in(*_clean_memory(copy.deepcopy(read)))
            self._unsaved = self._unsaved or not self._blank
        elif read is not None and read != own[-1]:
            self._unsaved = True  # an older one of ours is back: nothing new in it, but it must not stay
        elif read is None and own and self._records:
            self._unsaved = True  # the file is gone or unusable
        if writable:
            self._unread = None
        if self._blank and (self._unread is None or self._unread["failed"]):
            self._blank, self._no_memory = False, read is None
        return writable

    def _inspect(self):
        """Executor: (content of the file or None, may the file be written)."""
        data, why = _read_memory(self._store.path, self._store.key)
        if why is None:
            return data, True
        unread = self._unread
        if isinstance(why, OSError):
            # Perhaps only for a moment (a disk error, too many open files): the file may be sound.
            if unread is None:
                self._unread = {"since": self._clock(), "failed": False}
                _LOGGER.warning("Storage Monitor: the notification memory %s cannot be read (%s); trying again in %s "
                                "minutes", self._store.path, why, SAVE_AGAIN_AFTER // 60)
            if unread is None or 0 <= self._clock() - unread["since"] < SAVE_AGAIN_AFTER:
                self._unsaved = True
                return None, False
        self._unsaved = True
        try:
            kept = set_aside(self._store.path)
        except OSError as err:
            if unread is None or not unread["failed"]:
                _LOGGER.warning("Storage Monitor: the notification memory %s cannot be used (%s) and cannot be set aside "
                                "(%s); it is not overwritten, new changes are kept in memory only",
                                self._store.path, why, err)
            self._unread = {"since": 0.0, "failed": True}
            return data, False
        _LOGGER.warning("Storage Monitor: the notification memory %s cannot be used (%s). It is kept as %s and a new "
                        "one is written; a problem that lasts may be sent to phones once more",
                        self._store.path, why, kept)
        return data, True

    def _process(self):
        return self.hass.data.setdefault(OWN, {}).setdefault(
            self._store.key, {"contents": deque(maxlen=32), "clear": set(), "unsure": set()})

    def _own(self):
        return self._process()["contents"]

    def _take_in(self, records, legacy):
        """The file is the memory of a new run; later a restored file adds what this run does not know.

        It must never hide a new problem: one that was seen as gone is over, whatever
        an older file says, and phones told about an earlier one are told again.
        """
        process = self._process()
        for key, record in records.items():
            mine = self._records.get(key)
            if key not in process["clear"] and (self._blank or mine is None):
                self._records[key] = record
                process["unsure"].discard(key)
                if record["dismissed"]:
                    _take_down(self.hass, key)
            elif mine is not None and (record["since"] == mine["since"] or key in process["unsure"]):
                # Phones that the file says were told are not told again.
                mine["pending"] = {name: state for name, state in mine["pending"].items() if name in record["pending"]}
        known = {key.split(":", 1)[0] for key in (*self._records, *process["clear"])}
        self._legacy.update({event: since for event, since in legacy.items() if self._blank or event not in known})

    def _listen(self):
        from homeassistant.core import callback  # noqa: PLC0415

        @callback
        def _on_notifications(update_type, notifications):
            if getattr(update_type, "value", update_type) == "removed":
                self._closed(set(notifications))

        self._unsubscribe.append(_persistent().async_register_callback(self.hass, _on_notifications))
        if not self.config["notify_services"]:
            return

        @callback
        def _on_service(event):
            # A phone registers its service some time after Home Assistant starts.
            if event.data.get("domain") == "notify" and any(
                    event.data.get("service") in record["pending"] for record in self._records.values()):
                self._reschedule()

        @callback
        def _on_service_removed(event):
            if event.data.get("domain") == "notify":
                self._forget_failures(lambda service, _state: service == event.data.get("service"))

        self._unsubscribe.append(self.hass.bus.async_listen("service_registered", _on_service))
        self._unsubscribe.append(self.hass.bus.async_listen("service_removed", _on_service_removed))

    def _forget_failures(self, which):
        """A notify service that comes back is tried from the beginning."""
        for record in self._records.values():
            for service, state in record["pending"].items():
                if which(service, state):
                    record["pending"][service] = {"failures": 0, "at": None}

    def _closed(self, notification_ids):
        """Closed on screen by the user; Home Assistant clearing up while it stops is not that."""
        if self.hass.is_stopping:
            return
        shown, changed = _shown(self.hass), False
        for key in [key for key in shown if notification_id(key) in notification_ids]:
            shown.pop(key)
            if key in self._records:
                self._records[key]["dismissed"] = changed = True
        if changed:
            self._remember()
            self._unsaved = True
            # At once: a restart may come before the next measurement.
            self.hass.async_create_task(self._save(), f"{DOMAIN}_notification_closed")

    def _notice_closed_during_reload(self):
        shown = _shown(self.hass)
        if self.hass.is_stopping or not shown:
            return
        present = _persistent()._async_get_or_create_notifications(self.hass)
        for key in [key for key in shown if notification_id(key) not in present]:
            shown.pop(key)
            if key in self._records:
                self._records[key]["dismissed"] = True

    def schedule(self, source):
        """Coordinator listener: source() returns (status, backup, labels)."""
        self._source = source
        if self._task is not None and not self._task.done():
            self._again = True
            return
        self._task = self.hass.async_create_task(self._run(), f"{DOMAIN}_notifications")

    def _reschedule(self):
        if self._source is not None:
            self.schedule(self._source)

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
        while self._unsubscribe:
            self._unsubscribe.pop()()
        if self._cancel_retry:
            self._cancel_retry()
            self._cancel_retry = None
        self._source = None
        task = self._task
        if task is not None and not task.done():
            task.cancel()
            try:
                await task
            except BaseException:  # noqa: BLE001 - cancelled on unload
                pass
        if self._unsaved:
            # The last chance before a restart; while Home Assistant stops, its Store writes at the very end.
            try:
                async with asyncio.timeout(SAVE_TIMEOUT):
                    await self._save()
            except TimeoutError:
                _LOGGER.warning("Storage Monitor: saving the notification memory takes too long; not waiting for it")
        self._stopped = True

    def _remember(self):
        data = {"version": STORE_VERSION, "active": copy.deepcopy(self._records)}
        if self._legacy:
            data["legacy"] = dict(self._legacy)  # not matched to a disk yet
        if self._blank:
            return data  # the unread file knows more: a next run has to wait for it as well
        self.hass.data[MEMORY] = {self._store.key: data}  # only of this entry
        own, content = self._own(), json.loads(json.dumps(data))
        if content in own:
            own.remove(content)
        own.append(content)
        return data

    def _newest(self):
        return self.hass.data.get(MEMORY, {}).get(self._store.key)

    async def _save(self):
        """A full disk must not stop the notifications: kept in memory and saved again until it is on disk."""
        async with self._saving:
            if self._stopped:
                return  # the next run has a newer memory
            self._unsaved = True
            self._remember()  # at once: also when this is stopped before the file is written
            writable = await self._check_file()
            data = self._remember()
            writing = asyncio.ensure_future(self._write(data)) if writable else None
            try:
                written = writing is not None and await asyncio.shield(writing)
            except asyncio.CancelledError:
                self.hass.async_create_background_task(self._after_late_write(writing, data), f"{DOMAIN}_late_write")
                raise
            except Exception:  # noqa: BLE001 - any storage error
                written = False
            self._unsaved = not written
            if self._unsaved and writable and not self._reported_unsaved:
                _LOGGER.warning("Storage Monitor: the notification memory could not be saved; trying again every "
                                "%s minutes", SAVE_AGAIN_AFTER // 60)
            self._reported_unsaved = self._unsaved
        self._plan_retry()

    async def _write(self, data):
        await self._store.async_save(data)
        # Home Assistant only logs a failed write, so the file itself is asked.
        return self.hass.is_stopping or await self.hass.async_add_executor_job(self._is_on_disk, data)

    def _is_on_disk(self, data):
        return json.loads(json.dumps(data)) == read_payload(self._store.path, self._store.key)[0]

    async def _after_late_write(self, writing, data):
        """A write nobody waited for has ended: it must not leave an older memory on disk than the newest."""
        await asyncio.wait([writing])
        try:
            writing.exception()
            while (latest := self._newest()) is not data:
                if latest is None:  # this entry was removed in the meantime
                    return await self._store.async_remove()
                data = latest
                await self._store.async_save(data)
        except Exception:  # noqa: BLE001 - the run that is active checks its own save
            _LOGGER.debug("The late notification memory could not be replaced", exc_info=True)

    def _drop(self, key):
        self._records.pop(key, None)
        _take_down(self.hass, key)

    async def async_evaluate(self, status, backup, labels):
        async with self._lock:
            async with self._saving:
                await self._check_file()
            before = copy.deepcopy(self._records)
            self._notice_closed_during_reload()
            events = evaluate(status, backup, labels, self.config["full_soon_days"], self._records,
                              self.config["events"]["disk_critical"])
            self._update(status, events)
            if self._records != before or self._unsaved:
                await self._save()
            self._show()
            await self._send_pending()

    def _update(self, status, events):
        """Settle the records with one evaluation."""
        enabled, process = self.config["events"], self._process()
        for key in {*self._records, *_shown(self.hass)}:
            # Switched off, or the disk is no longer measured.
            if not enabled[key.split(":", 1)[0]] or (status is not None and key not in events):
                self._drop(key)
                process["clear"].discard(key)
                process["unsure"].discard(key)
        for key, details in events.items():
            event = key.split(":", 1)[0]
            if not enabled[event] or details is None:
                continue
            if details is False:
                self._drop(key)
                process["clear"].add(key)
                process["unsure"].discard(key)
                continue
            record = self._records.get(key)
            if record is None:
                record = self._records[key] = {"since": float(self._clock()), "dismissed": False, "covered": False,
                                               "causes": [], "details": None, "pending": {}}
                if self._no_memory and key not in process["clear"]:
                    process["unsure"].add(key)
                if not details.get("covered") and self._legacy.pop(event, None) is None:
                    record["pending"] = {name: {"failures": 0, "at": None} for name in self.config["notify_services"]}
            record["covered"] = details.get("covered", False)
            record["causes"] = details.get("causes", [])
            record["details"] = {name: value for name, value in details.items() if name not in ("causes", "covered")}
            if record["covered"]:
                # The disk is already in the more serious notification.
                record["pending"] = {}
                _take_down(self.hass, key)
        for event in list(self._legacy):
            known = [value for key, value in events.items() if key.split(":", 1)[0] == event]
            if known and not any(value is None for value in known):
                self._legacy.pop(event)
        for record in self._records.values():
            record["pending"] = {name: state for name, state in record["pending"].items()
                                 if name in self.config["notify_services"]}

    def _show(self):
        """Home Assistant: create, bring back after a restart or replace a changed text. No phones."""
        shown, lang = _shown(self.hass), language(self.hass)
        for key, record in self._records.items():
            if record["dismissed"] or record["covered"] or record["details"] is None:
                continue
            text = texts(key.split(":", 1)[0], record["details"], lang, self.config)
            if text is not None and shown.get(key) != text:
                shown[key] = text
                _persistent().async_create(self.hass, text[1], title=text[0], notification_id=notification_id(key))

    async def _send_pending(self):
        """Only phones that have not got the message; the record is saved before and after."""
        if self._blank:
            return self._plan_retry()  # the file may say that the phones were told
        lang, sending = language(self.hass), self.hass.data.setdefault(SENDING, {})
        wanted = {(key, service, record["since"]) for key, record in self._records.items() for service in record["pending"]}
        for item in [item for item, task in sending.items() if task.done() and item not in wanted]:
            del sending[item]
        for key, record in list(self._records.items()):
            text = record["details"] and texts(key.split(":", 1)[0], record["details"], lang, self.config)
            if not text:
                continue
            for service, state in list(record["pending"].items()):
                if service not in record["pending"]:
                    continue  # a file restored in the meantime says that this phone was told
                now, item = self._clock(), (key, service, record["since"])
                task = sending.get(item)
                if task is not None and not task.cancelled():
                    # The run before a reload already sent it; its result decides.
                    await self._settle(item, record, state)
                    continue
                if state["failures"] > len(RETRY_AFTER):
                    if not self.hass.services.has_service("notify", service):
                        record["pending"][service] = {"failures": 0, "at": None}
                        await self._save()
                    continue
                if state["at"] is not None and now < state["at"] <= now + RETRY_AFTER[-1]:
                    continue
                if not self.hass.services.has_service("notify", service):
                    self._report(service, "is not available yet; it gets the message when it is back")
                    continue
                sending[item] = self.hass.async_create_task(
                    self._send(service, *text), f"{DOMAIN}_notification_send")
                await self._settle(item, record, state)
        self._plan_retry()

    async def _send(self, service, title, message):
        """The name of the error, or None when the phone took the message."""
        try:
            async with asyncio.timeout(SEND_TIMEOUT):
                await self.hass.services.async_call(
                    "notify", service, {"title": title, "message": message}, blocking=True)
        except Exception as err:  # noqa: BLE001 - one phone must not stop the others
            return type(err).__name__
        return None

    async def _settle(self, item, record, state):
        """Wait for the result; an unload stops the waiting, not the message."""
        service, sending = item[1], self.hass.data[SENDING]
        error, failures = await asyncio.shield(sending[item]), state["failures"]
        if error is None:
            self._reported.discard(service)
            record["pending"].pop(service, None)
        elif failures < len(RETRY_AFTER):
            self._report(service, f"did not accept the message ({error}); trying again later")
            record["pending"][service] = {"failures": failures + 1, "at": self._clock() + RETRY_AFTER[failures]}
        else:
            _LOGGER.warning("Storage Monitor: notify.%s did not accept the message (%s) %s times; not trying again "
                            "for this problem", service, error, failures + 1)
            record["pending"][service] = {"failures": failures + 1, "at": None}
        # In memory at once, so a run stopped while saving does not leave the result to be counted again.
        self._remember()
        sending.pop(item, None)
        await self._save()

    def _report(self, service, what):
        if service not in self._reported:
            self._reported.add(service)
            _LOGGER.warning("Storage Monitor: notify.%s %s", service, what)

    def _plan_retry(self):
        if self._cancel_retry:
            self._cancel_retry()
            self._cancel_retry = None
        times = [state["at"] for record in self._records.values() for state in record["pending"].values()
                 if state["at"] is not None]
        if self._unsaved:
            times.append(self._clock() + SAVE_AGAIN_AFTER)
        if not times or self._source is None:
            return
        from homeassistant.core import callback  # noqa: PLC0415
        from homeassistant.helpers.event import async_call_later  # noqa: PLC0415

        @callback
        def _retry(_now):
            self._cancel_retry = None
            self._reschedule()

        self._cancel_retry = async_call_later(
            self.hass, min(max(min(times) - self._clock(), 1), RETRY_AFTER[-1]), _retry)

    @property
    def active(self):
        """Lasting problems per event; no disk names or IDs."""
        return dict(Counter(key.split(":", 1)[0] for key in self._records))
