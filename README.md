# Storage Monitor

![Storage Monitor — disk, database and backup usage](banner.png)


<!-- marketing-gallery -->
<p align="center">
  <a href="docs/screenshots/marketing/showcase-01.jpg"><img src="docs/screenshots/marketing/showcase-01-800.jpg" alt="Where your disk space goes" width="400"></a>
  <a href="docs/screenshots/marketing/showcase-02.jpg"><img src="docs/screenshots/marketing/showcase-02-800.jpg" alt="Growth over time" width="400"></a><br>
  <a href="docs/screenshots/marketing/showcase-03.jpg"><img src="docs/screenshots/marketing/showcase-03-800.jpg" alt="Add-ons by data size" width="400"></a>
  <a href="docs/screenshots/marketing/showcase-04.jpg"><img src="docs/screenshots/marketing/showcase-04-800.jpg" alt="Backups under control" width="400"></a>
</p>
<!-- /marketing-gallery -->

Inspect Home Assistant host disk usage and the storage sizes the Supervisor
actually exposes, including backups. Add the card to read Supervisor data directly. Optionally select existing
Recorder sensors to explore measured storage history for the last 7 or 30 days.

[![Version](https://img.shields.io/github/v/release/MacSiem/ha-storage-monitor)](https://github.com/MacSiem/ha-storage-monitor/releases) [![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

## How it works

**It reads automatically when you are an administrator and the installation
has the Supervisor.** The card needs no configuration:

1. **Disk gauge from Supervisor.** On load it calls the Supervisor API
   (`supervisor/api` → `/host/info`, `/os/info`) for total / used / free disk
   space in GiB, hostname and OS version. The usage ring covers the Supervisor data filesystem. The
   category chart includes measured sizes only and does not claim to
   account for all used disk space.
2. **Real sizes where the API provides them.** Backup inventory sizes come from the
   main copy's `size_bytes` in `supervisor/api` → `/backups`; the overview
   category sums only proven local-copy sizes and marks incomplete data partial.
   The local backup folder is not assumed to be on the data filesystem.
   **Add-on sizes** are measured on request, see [Add-ons by size](#add-ons-by-size).
3. **Clear unavailable and estimated values.** The recorder database size is
   not exposed by the `recorder/info` WebSocket call in current Home
   Assistant, so without the Integration, which measures it, the card shows
   *Not measured* instead of inventing a value. The
   config/`www`/`.storage`/`media`/`share` values on the Files & Folders tab
   are *Not measured*; this browser card cannot measure directory sizes, including
   `/backup` and `/addons`. Backup inventory can include remote locations.
   Integrations are counted via `config_entries/get`, without assigning
   imaginary byte sizes. Partial add-on and backup totals are labelled.
4. **Comparable with Settings → System → Storage.** Home Assistant's storage
   page reads the same disk but counts the space the filesystem reserves for
   the system as used (used = total − free) and gives sizes in binary units
   (GiB) labelled GB. The card counts only space in use, and with the
   Integration shows decimal GB. The overview names the reserved space and
   the numbers the storage page shows, for example *counts the 20.0 GB
   reserved for the system as used, so it shows 33% used … 329.0 GB free
   here is 306.4 GB there*.

With the Integration, the card reads the latest sample: each filesystem is
sampled every 30 minutes, and Refresh does not measure again. The status line
says how old the shown sample is and when the next one is due. The age and the
time-to-full estimate use the Home Assistant clock, so a wrong clock on a phone
does not make a reading look old; the estimate is calculated once for each new
sample. The add-on and
backup lists come only from the Supervisor read; with the Integration or a
sensor pair the tabs say where Home Assistant lists them (Settings → Apps,
Add-ons in older Home Assistant, and Settings → System → Backups) and offer
*Try again* only when a Supervisor read failed.

### Add-ons by size

When an administrator opens the **Add-ons & integrations** tab on Home Assistant OS
or Supervised, the card asks the Supervisor for the same measurement that
Settings → System → Storage uses (`/host/disks/default/usage`) and sorts the add-ons
by the size of their data. The programs of the add-ons are not included.

- The Supervisor goes through all files on the data disk, which can take several
  minutes on a large disk. The card shows that it is measuring, and you can leave the
  tab. All cards on the page share one measurement.
- It is never repeated in the background. The result, with its time, stays until you
  press ⟳ Refresh or reload the page. When a card starts on this tab by itself,
  nothing is measured until you press *Measure sizes*.
- This needs Home Assistant 2026.1 and Supervisor 2025.08.2 or newer. On an older
  version, or when the measurement fails, the card says so, offers *Try again* where it
  can help and shows *Not measured*, never an estimate.

### What is automatic vs. manual

| Automatic | Manual (optional) |
|---|---|
| Disk gauge + category breakdown on load | Nothing required to start |
| Backup sizes when exposed by Supervisor | Switching between five tabs and the explicit cleanup review action |
| Refresh after 2 minutes on the next HA update | Manual refresh (⟳ button); opening the add-on list measures add-on sizes |
| Measured capacity and review prompts | Reviewing backup retention or stopped add-ons in HA |
| Current measurements and their read status | Selecting two recorded sensors and refreshing measured history |

## Screenshots

| Light | Dark |
|---|---|
| ![Overview, light theme](docs/screenshots/card-main-light-5.4.7.png) | ![Overview, dark theme](docs/screenshots/card-main-dark-5.4.7.png) |

| Recorded history, light | Recorded history, dark |
|---|---|
| ![Measured history, light theme](docs/screenshots/card-history-light-5.4.7.png) | ![Measured history, dark theme](docs/screenshots/card-history-dark-5.4.7.png) |

*Version 5.4.7 rendered in Chrome with example data, not a real household
([how the images were made](docs/screenshots/README.md)).*

## Installation

Requires Home Assistant 2025.2 or newer. Storage measurements require an
administrator account on Home Assistant OS / Supervised for Supervisor measurements.
Core / Container installations can show current capacity from an explicitly selected
used/capacity sensor pair. Supervisor categories remain unavailable for that filesystem.
Measured history also requires Recorder and History to be enabled.

**New installation.** In HACS, download **Storage Monitor**. When HACS lists it
as an **Integration**, restart Home Assistant and add **Storage Monitor** in
Settings → Devices & services. (Where HACS still lists it as a **Dashboard**,
the card is ready after a browser reload and works on its own; the integration
can be added later, see the end of the next section.) The filesystem holding the HA configuration is
preselected, so the setup form can be submitted unchanged; add other filesystems
visible to HA if needed. The integration adds the card to your dashboards by
itself: reload the browser and add `custom:ha-storage-monitor`. The optional
panel and native forecast sensor can be selected during setup. The sensor
follows normal HA entity permissions and may be visible to household users.

Without HACS, download the source archive of the latest
[GitHub release](https://github.com/MacSiem/ha-storage-monitor/releases/latest),
copy the folder `custom_components/ha_storage_monitor` to
`/config/custom_components/`, restart Home Assistant and add the integration.

### Nothing to do when you update

- **Installed earlier from HACS as a Dashboard (card only)?** Nothing changes.
  That entry keeps working and keeps getting updates in HACS as before.
- **Want the integration's extras** (measured history kept by Home Assistant,
  the fill forecast, the database size, measurements on Core / Container)?
  Adding the integration is optional (how: see the last paragraph of this
  section). When both are installed, the card loads
  from exactly one of them – the newer copy, and the integration's copy when
  both have the same version – and switches by itself when either is updated
  or removed. You do not edit resources, there is no repair to confirm, and
  your cards and their settings stay as they are.
- **YAML-managed resources** are never edited. The integration adds the card as
  a frontend module only when your resources do not list a copy that can load.
  To list the integration's copy yourself, use
  `/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.4.7` with `type: module`.
- Removing the integration hands the card back to the Dashboard entry, if it is
  still installed.

HACS keeps an installed entry in its category. Only if you deliberately want
the Dashboard entry itself to become an Integration entry: remove it in HACS,
restart, download Storage Monitor as an Integration, restart again and add the
integration. Your cards keep their settings.

## Instalacja

Wymaga Home Assistant 2025.2 lub nowszego. Pomiary z Supervisora wymagają konta
administratora i Home Assistant OS / Supervised. W Core / Container karta pokazuje
pojemność z wybranej pary czujników zajętości i pojemności.

**Nowa instalacja.** W HACS pobierz **Storage Monitor**. Gdy HACS pokazuje go
jako **Integration**, uruchom Home Assistant ponownie i dodaj **Storage Monitor**
w menu Ustawienia → Urządzenia oraz usługi. (Tam, gdzie HACS pokazuje go jeszcze jako
**Dashboard**, karta działa samodzielnie po odświeżeniu przeglądarki, a
integrację można dodać później, patrz koniec następnej sekcji.) Integracja sama dodaje kartę do
pulpitów: odśwież przeglądarkę i dodaj `custom:ha-storage-monitor`.

Bez HACS pobierz archiwum źródeł najnowszego
[wydania na GitHubie](https://github.com/MacSiem/ha-storage-monitor/releases/latest),
skopiuj folder `custom_components/ha_storage_monitor` do
`/config/custom_components/`, uruchom HA ponownie i dodaj integrację.

### Przy aktualizacji nic nie trzeba robić

- **Instalacja z HACS jako Dashboard (sama karta)?** Nic się nie zmienia. Ten
  wpis działa dalej i jak dotąd dostaje aktualizacje w HACS.
- **Dodatkowe funkcje integracji** (historia pomiarów w Home Assistant,
  prognoza zapełnienia, rozmiar bazy danych, pomiar w Core / Container) są
  opcjonalne (jak dodać: ostatni akapit tej sekcji). Gdy zainstalowane są obie, karta ładuje się z dokładnie jednej –
  nowszej kopii, a przy tej samej wersji z kopii integracji – i przełącza się
  sama, gdy którąś zaktualizujesz albo usuniesz. Nie edytujesz zasobów, nie ma
  naprawy do zatwierdzenia, a karty i ich ustawienia zostają bez zmian.
- **Zasoby zarządzane w YAML** nie są edytowane. Integracja dodaje kartę jako
  moduł frontendu tylko wtedy, gdy zasoby nie wskazują działającej kopii.
  Kopię integracji możesz wpisać sam:
  `/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.4.7` z `type: module`.
- Usunięcie integracji oddaje kartę wpisowi Dashboard, jeśli jest zainstalowany.

HACS zostawia zainstalowany wpis w jego kategorii. Tylko jeśli świadomie chcesz
zmienić sam wpis Dashboard na Integration: usuń go w HACS, uruchom HA ponownie,
pobierz Storage Monitor jako Integration, uruchom ponownie i dodaj integrację.
Karty zachowują ustawienia.

## Quick start

```yaml
type: custom:ha-storage-monitor
```

No options are required for current Supervisor measurements.

### Optional filesystem sensors and measured history

Open the card's visual editor and select **Used sensor** and **Capacity sensor**.
Both must already exist and have the `data_size` device class. Recorder must
record them to show measured history. Give the filesystem a clear name and confirm that both sources measure
the same filesystem. The card never guesses this relationship or creates sensors.
Changing either source or the scope clears that confirmation until you review it.

For example, replace these IDs with your own existing sensors:

```yaml
type: custom:ha-storage-monitor
measured_history:
  used_entity: sensor.disk_used
  total_entity: sensor.disk_capacity
  scope: Home Assistant data filesystem
  same_filesystem: true
```

The same confirmed pair supplies current capacity in **Overview** directly from HA
states, including on Core / Container. This explicitly selects that filesystem:
unavailable or invalid values show no data and never fall back to the Supervisor host.
Current capacity does not require a history refresh or Recorder. Values are normalized
to decimal GB; **Free (calculated)** is capacity minus used space. Source IDs, scope
and source timestamps are shown. Supervisor categories are unavailable for this scope;
the card does not attribute disk usage to backups or add-ons on another filesystem.
The administrator requirement remains. Without a selected pair, the default is Supervisor.
With the automatic data source, Home Assistant OS and Supervised installations keep
the Supervisor view even when the integration is installed, except the **Measured
history** tab, which shows the integration's history and fill forecast for the
filesystem that holds your configuration; other installations use
the integration. If the integration measures several filesystems and not the one
with your configuration, that tab asks you to choose a filesystem. Choose the integration in the card editor to use it explicitly.

If the integration is installed, the editor can also find System Monitor sensor
pairs per filesystem. Review a unique active **used / free** pair and explicitly
confirm it before applying it. Existing manual sensor choices are never replaced.
An explicit integration selection is retained; switch to **Existing sensors / Supervisor**
before applying a suggested pair.
This fallback displays the two measured values; total capacity, percentage and
Recorder history remain unavailable. Missing, disabled or ambiguous pairs are not
suggested. A missing or unavailable selected sensor does not switch filesystems.

In **Measured history**, choose 7 or 30 days. History from the integration loads
by itself; select **Refresh history** to read Recorder history of selected sensors
or to read again. The range ends at the time of the request. Select a plotted point, use the
previous/next buttons or switch to **Data** to inspect the same recorded event.
Dates follow Home Assistant profile preferences, including its display time zone; details also include UTC, the source
entity, original value and unit, and exact bytes. The plot uses GiB for both space
measurements. Decimal units such as GB and binary units such as GiB are converted
separately.

A cross marks a missing value outside the value axis; zero remains a measured
zero. Capacity changes have a Δ marker. Grey intervals indicate unknown continuity.
Recorder events are not connected or interpolated; a recorded state does not prove
continuous measurement. Recorder sensor history itself does not produce a fill-date
forecast. For an Integration filesystem, the card can separately show a qualified
estimate based on local samples; the optional forecast sensor is not required for
the card to show it. When the evidence is insufficient, the forecast is unknown.
Recorder coverage and retention remain unknown:
a successful read does not prove a complete 7- or 30-day history. Requests are
split into daily intervals; client inspection stops at 12,000 records or 2,400
events and labels the result partial. Data pages show 50 events at a time.

### When a disk is unplugged, replaced or selected again

- **Unselected and selected again** in the integration options: the disk gets
  its old ID, sensors and history back (measurements are kept for 30 days).
  Up to 128 unselected disks are remembered. Beyond that, disks without any history or
  sensors left are forgotten first, then the oldest; the Home Assistant log names
  each forgotten disk that still had history or sensors.
- **The disk with the Home Assistant configuration** is always the same one for the
  integration. After you install Home Assistant OS again and restore a backup, or move to a
  new or bigger disk, its ID, sensors, history and notifications go on by
  themselves; only the forecast starts again. The same goes for the other folders on that disk,
  such as `/media`, `/share` and `/backup` of Home Assistant OS. A folder that was on another disk
  (a USB disk, for example) when it was last measured is not one of them, even under the same path.
- **Another device number** (a USB disk plugged in again, a network share mounted
  again): the disk keeps its ID and history when the mount point, the folder on the
  disk, the filesystem type and the device or share name are the same, and either the
  ID of its filesystem or, without one, the size to the byte is the same too. A network
  share may change its size. A disk such as `/dev/sda1` may come back as
  `/dev/sdb1`. The forecast starts again, because nothing was measured in between.
- **Another disk in the same place** does not get the old history. Measuring stops and
  the card says so: open Settings → Devices & services → Storage Monitor → Configure,
  leave the place selected and submit; the new disk gets a new ID and its own history.
  If the previous disk comes back, its measurements go on.
  The new disk gets **new sensors**, with `_2` (then `_3`, …) at the end of their entity IDs,
  and the old sensors stay *unavailable*. Automations, scripts and dashboards are not changed.
  To move them, open each old sensor under Settings → Devices & services → Entities and see
  under *Related* what uses it. *Related* only lists them: open each automation or script and
  choose the new sensor (`..._2`) in its editor; dashboards that name the sensor in their
  cards have to be edited too. Do not give the new sensor the old entity ID:
  the history of two disks would then be under one name, and the previous disk, when it is
  back, uses the old sensors again.
- **A disk or network share that is only away** counts as *unavailable*, not as another
  disk, also when the folder it was mounted on shows in its place (a USB disk not mounted
  before a container started, a network share that does not answer). It keeps its ID, also when
  you submit the options, and goes on when it is back. A folder that you put in place of a
  whole disk or share on purpose looks the same, and so Storage Monitor waits for the
  old one and keeps its history. To measure the folder, unselect it, submit, and select it again.
  If it is the only place selected, select another one first: at least one has to stay selected.
- **The whole system disk** (the root of the disk, for example `/mnt/data` given to a
  container) or a folder under another path counts as another disk after a new installation:
  submit the options. The old history is kept for 30 days. In two cases a folder under
  another path looks like a disk that is only away and stays *unavailable* after a new
  installation, even when you submit: the new path ends with the old one (`/media`, now
  `/data/media`), or the old folder was on a btrfs disk. Then unselect it, submit, and select it again.
- **Disks that cannot be told apart.** ext2, ext3, ext4 and btrfs disks are recognised by
  the ID of their filesystem. Other types (exFAT, FAT, NTFS, XFS, ZFS) have no such ID
  here. **If you swap two such disks of the same type and exactly the same size, Storage
  Monitor takes one for the other and continues the wrong history.** Nothing is lost, but the
  measurements of both disks are then in one history. Disks formatted as ext4 do not have
  this problem. The same can happen
  when such a disk gets the same device name and number as the one before.
- If an earlier version already made a second set of sensors (names ending in
  `_2`), nothing is deleted or merged. The present ones go on; remove the old
  ones in Home Assistant if you do not need them.

### Inny dysk w tym samym miejscu (po polsku)

Nowy dysk w tym samym miejscu nie przejmuje historii poprzedniego. Po zatwierdzeniu w opcjach
dostaje **nowe sensory** z końcówką `_2` (potem `_3`, …) w identyfikatorze encji, a stare
zostają *niedostępne*. Automatyzacje, skrypty i pulpity nie zmieniają się same. Aby je przenieść,
otwórz każdy stary sensor w menu Ustawienia → Urządzenia oraz usługi → Encje, sprawdź w sekcji
*Powiązane*, co go używa. Ta sekcja tylko to wskazuje: otwórz każdą automatyzację i skrypt
i w ich edytorze wybierz nowy sensor (`..._2`); karty pulpitu, które mają wpisany sensor,
też trzeba poprawić. Nie nadawaj nowemu sensorowi starego identyfikatora encji: historia dwóch
dysków byłaby wtedy pod jedną nazwą, a poprzedni dysk po powrocie znów używa starych sensorów.

### Refresh results

The result remains visible after refreshing. **Success** means the supported
Supervisor sources were read; unsupported size measurements remain unavailable.
For history and the small variants, **Partial** also makes unknown measurement
coverage explicit even after a successful request. **No data** means no measurements
were returned or Supervisor is unavailable. **Error** reports a failed read without
showing private server details. **Not checked** is shown while the first read or a
manual refresh is pending; the previously loaded values stay on screen meanwhile.
The automatic refresh keeps the current view and result, shows progress only on
the ⟳ Refresh button and updates the content only when the values changed.
After a connection or account change, refresh explicitly to obtain a current
result. Cleanup suggestions are advisory and never delete backups or files.

### Optional sidebar panel (`configuration.yaml`)

With the Integration, enable **Show administrator panel** in its options instead.
On phones that panel shows Home Assistant's toolbar with the menu button and the
title. The YAML below is only for installations that use the card without the Integration.

```yaml
panel_custom:
  - name: ha-storage-monitor
    sidebar_title: Storage Monitor
    sidebar_icon: mdi:harddisk
    url_path: ha-storage-monitor
    js_url: /hacsfiles/ha-storage-monitor/ha-storage-monitor.js
    embed_iframe: false
    config: {}
```

After restart, **Storage Monitor** appears in the HA sidebar. The `js_url` is the
same HACS path as the dashboard resource above; if you copied the file manually
to `/config/www/`, use `/local/ha-storage-monitor.js` instead.

## Notifications

With the Integration you do not need an automation to hear about real problems.
Out of the box Storage Monitor creates one Home Assistant notification (the bell
in the sidebar) when:

- a disk is **almost full**: at least 90 % used, or expected to be full within
  30 days. The notification names the filesystem, the used share, the free
  space and, when known, the days until full;
- an **automatic backup failed**: it names when it started and the last
  successful automatic backup. A backup that is still running does not count.

Each disk and each problem has its own notification, so it is never duplicated,
and it disappears by itself when the problem is gone: for a disk, when less than
88 % is used and it is not expected to be full within 33 days. An unknown forecast
or an unplugged disk alone does not end it; while the forecast is unknown, the last one
is recalculated for the space that is free now (the text says so), so a clean-up or a
bigger disk ends it. After a restart an ongoing problem returns to Home Assistant
silently, without phones; a notification you closed stays closed
until the problem ends (for a backup: until one succeeds, also when the next one
fails too). Turning the notification off, or disabling or removing
the integration, takes it down. The text follows the Home Assistant language
(English or Polish) and says what to do.

Home Assistant shows these notifications to every signed-in user, also to
household members, including the name or path of the disk.

In **Settings → Devices & services → Storage Monitor → Configure** an
administrator can:

- switch each notification on or off (both are on by default);
- switch on an earlier warning, *the disk will fill up within N days* (off by
  default, N = 60, from 31 to 365);
- choose notify services such as `notify.mobile_app_…` to get the same message
  on phones. When a phone does not accept the message, it is tried again after 5, 15
  and 60 minutes and then no more for this problem, until its notify service goes
  away and comes back (also with a restart of Home Assistant). A phone without a
  service gets the message when the service appears. The other phones are not
  notified again;
- tick *Send a test notification after saving*.

The action `ha_storage_monitor.send_test_notification` (administrators only)
sends the same test from a script.

Settings → System → Repairs is used only when you have to act and the problem does not
go away by itself: the saved history cannot be read (the file is kept unchanged;
restore it from a backup or move it aside), it was saved by a newer version of
Storage Monitor (update the integration), it cannot be saved, for example
because the disk is full (measuring goes on and saving is tried again every
30 minutes; free some space), or the Recorder database
size cannot be measured (an unsupported database, or the size query fails
again and again). Each Repair says the cause and what to do.

When a value is unknown, the card says why instead of showing a dash: for
example that the forecast is still collecting data (since when and when the
first estimate can come), that the Recorder is not running, or that no
automatic backup has been made yet.

The integration remembers which phones were told in a small file in `.storage`.
When that file is damaged, it is kept next to the new one with `.corrupt` in its
name and the Home Assistant log says so; a problem that lasts may then be sent once
more. A file restored from a backup is read, also while Home Assistant runs, and removing
the integration removes the kept copies too.

### Powiadomienia

Z integracją nie potrzebujesz automatyzacji. Od razu po instalacji Storage
Monitor tworzy jedno powiadomienie Home Assistant, gdy dysk jest **prawie
pełny** (zajęte co najmniej 90 % albo zapełni się w ciągu 30 dni) lub gdy
**automatyczna kopia zapasowa się nie udała** (kopia, która jeszcze trwa, się
nie liczy). Powiadomienie podaje zmierzone wartości i co zrobić, nie powtarza
się po restarcie i znika samo, gdy problem minie: dla dysku, gdy zajęte jest mniej
niż 88 % i nie zapełni się on w ciągu 33 dni. Każdy dysk ma osobne powiadomienie.
Po restarcie trwający problem wraca w Home Assistant po cichu, bez telefonów,
a zamknięte powiadomienie nie wraca, dopóki problem się nie skończy (przy kopii:
dopóki kolejna się nie uda). Gdy prognoza jest nieznana, ostatnia jest przeliczana
na obecne wolne miejsce, więc porządki lub większy dysk kończą problem. Gdy telefon
nie przyjmie wiadomości, próby są po 5, 15 i 60 minutach, a potem już nie dla tego
problemu, aż jego usługa zniknie i wróci (także po restarcie Home Assistant).
Telefon bez usługi dostaje wiadomość, gdy usługa się pojawi. Powiadomienia Home Assistant widzi każdy zalogowany
użytkownik, także domownik, razem z nazwą lub ścieżką dysku.
W menu **Ustawienia → Urządzenia
oraz usługi → Storage Monitor → Konfiguruj** administrator włącza lub wyłącza
każde powiadomienie, może włączyć wcześniejsze ostrzeżenie *dysk zapełni się
w ciągu N dni* (domyślnie wyłączone), wybrać usługi notify (telefony) i wysłać
powiadomienie testowe. W menu **Ustawienia → System → Problemy** wpis pojawia się
tylko wtedy, gdy trzeba działać:
zapisanej historii nie da się odczytać, zapisała ją nowsza wersja, nie da się jej
zapisać (np. brak miejsca; pomiary trwają dalej) albo nie da się zmierzyć
rozmiaru bazy Recordera. Gdy wartość jest nieznana, karta mówi dlaczego.

## Automations

The card itself creates no entities. The optional Integration adds these
entities on its *Storage Monitor* device (entity IDs are the same in every
language; `config` is the slug of the measured filesystem):

| Entity | Meaning |
|---|---|
| `binary_sensor.storage_monitor_problem` | On when a filesystem is at least 90 % full or full within 30 days, or the last automatic backup failed (a backup that is still running does not count). Attribute `reasons`: `disk_critical`, `backup_failed`. Attribute `disk_critical_sources`: the IDs of those disks (`source_uuid` of the disk sensors). |
| `sensor.storage_monitor_config_used_percent` | Used share of each measured filesystem (%), sampled every 30 minutes. |
| `sensor.storage_monitor_database_size` | Recorder database size, the same estimate as Settings → System → Repairs → System information (diagnostic). After a restart it keeps the last size until the Recorder has started. |
| `sensor.storage_monitor_last_backup` | Time of the last successful automatic backup; attribute `last_attempt_failed`. |
| `button.storage_monitor_refresh` | Reads the database size and the backup status now, and a disk only when its last sample is older than 30 minutes (diagnostic, administrators). |
| `sensor.storage_monitor_config_full_in_days` | Optional *days until full* per filesystem (enable it in the Integration options). Attributes `reason` and, while data is collected, `collecting_since`; the first estimate needs 24 hours of regular samples. |

The action `ha_storage_monitor.refresh` (administrators only) does the same. It
does not change the 30-minute sampling and can return the current values:

```yaml
action: ha_storage_monitor.refresh
response_variable: storage
```

The disk sensors Home Assistant already provides work as well:

- **Home Assistant Supervisor** integration (HA OS / Supervised): the *Home
  Assistant Host* device has *Disk free*, *Disk used* and *Disk total* sensors.
  They can be disabled by default; enable them under **Settings → Devices &
  services → Home Assistant Supervisor**.
- **System Monitor** integration: *Disk usage* (%), *Disk free* and *Disk use*
  sensors for a chosen mount point, for example `/`.

The entity IDs below are examples; copy the real ones from **Settings →
Devices & services → Entities**, because they depend on your language and installation.

```yaml
# configuration.yaml: used space in percent from the Supervisor host sensors
template:
  - sensor:
      - name: Host disk used percent
        unit_of_measurement: "%"
        state_class: measurement
        availability: >
          {{ has_value('sensor.home_assistant_host_disk_used')
             and states('sensor.home_assistant_host_disk_total') | float(0) > 0 }}
        state: >
          {{ (states('sensor.home_assistant_host_disk_used') | float
              / states('sensor.home_assistant_host_disk_total') | float * 100) | round(1) }}
```

```yaml
# Automation: notify when Storage Monitor reports a problem
alias: Storage problem
triggers:
  - trigger: state
    entity_id: binary_sensor.storage_monitor_problem
    to: "on"
    for: "00:15:00"
actions:
  - action: persistent_notification.create
    data:
      title: Storage problem
      message: >
        {{ state_attr('binary_sensor.storage_monitor_problem', 'reasons') | join(', ') }}.
        Open Storage Monitor to review the disk and backups.
```

```yaml
# Automation: notify when the System Monitor disk usage stays above 90 %
alias: Disk almost full
triggers:
  - trigger: numeric_state
    entity_id: sensor.system_monitor_disk_usage
    above: 90
    for: "00:15:00"
actions:
  - action: persistent_notification.create
    data:
      title: Disk almost full
      message: >
        Disk usage is {{ states('sensor.system_monitor_disk_usage') }} %.
        Open Storage Monitor to review backups and add-ons.
```

## Features

- **Overview** — host disk usage ring, measured category chart and per-category
  size/`Not measured` list (Backups, Database, Add-ons, Integrations, System & Other).
- **Add-ons & Integrations** — every installed add-on with available measured
  size/status/version, and config entries with their setup source and status. Setup source
  does not identify Core versus HACS provenance; the size of integrations is not measured.
- **Backups** — each backup with the main copy's measured `size_bytes` when
  available, date and type from Supervisor. The overview category covers only
  known local copies, using per-location bytes or bytes from a confirmed local
  main copy; remote and unknown copies are not treated as local usage.
- **Resources and folders**: known paths shown as *Not measured* because this card does not
  measure directories: `/config`, `/config/www`,
  `/config/custom_components`, `/config/.storage`, `/backup`, `/addons`,
  `/ssl`, `/media`, `/share`, sortable by size or name.
  Its **Largest measured resources** disclosure contains the former Top Consumers
  ranking of up to 10 positive measured items. Supervisor categories are a separate
  scope and do not form a complete breakdown of the selected filesystem.
- **Measured history** — recorded used space and capacity over 7 or 30 days,
  interactive Chart/Data views, exact source details and marked gaps/capacity changes.
- **Review cleanup options** is an explicit action above the tabs. It opens measured
  capacity warnings and prompts to review backup retention or stopped add-ons.
  The suggestions do not delete anything. Saved `cleanup` navigation never opens
  the action automatically.

## FAQ

**Do I have to configure anything?**
Current Supervisor measurements need no configuration. Optionally select two existing sensors for the same filesystem in the visual editor to use that filesystem for current capacity; Recorder enables measured history for those sensors.

**Why does it say "Requires Home Assistant OS / Supervised"?**
Without a selected sensor pair, the card needs the Supervisor API (`supervisor/api`)
for current disk, add-on and backup data. This is only available on Home Assistant OS or Home Assistant
Supervised installations — Home Assistant Container/Core setups don't expose
it. The Supervisor views show this notice; Measured history remains available
with configured Recorder sources.

**Are the sizes exact?**
Backup inventory sizes come from the main copy's `size_bytes` when available.
The local category uses confirmed local-copy bytes and may be partial; it does not
claim that the backup folder shares the Supervisor data filesystem. Add-on sizes are
the Supervisor's own measurement of their data folders, without the programs. Missing
values show *Not measured*, and incomplete totals are labelled partial. The recorder
database size comes from the Integration; without it the size is *Not measured*, because
Home Assistant's `recorder/info` response does not expose it. The Files & Folders tab is a
path inventory, not a filesystem scan; host disk usage cannot be allocated
to these categories reliably from the available API data.

**Does this send data anywhere?**
No. Everything runs locally in your browser against your own Home Assistant
instance — no telemetry, no analytics, no CDN-hosted assets. The only
outbound links are the optional Buy Me a Coffee / PayPal buttons and GitHub
install links, which only open if you click them.

## Variants, history and comparison

### Card sizes for dashboards

| Setting | Values | Behavior |
|---|---|---|
| `variant` | `button`, `tile`, `compact`, `full` | Missing or unrecognized values render the Full card exactly as in 5.3. The card picker creates Compact. |
| `appearance` | `card`, `flat`, `pill` | Look of the small sizes; `pill` matches round dashboard buttons. |
| `name`, `icon` | text, `mdi:` icon | Override the small-size label (default *Disk*, or your `title`) and icon. |
| `quick_actions` | `refresh` | Administrator *Refresh now* button on the small sizes (shown by default). |
| `tap_target`, `hold_action`, `double_tap_action` | `full`, `more-info`, `navigate`, `none` | Tap opens the Full card in a dialog by default. |
| `tabs`, `show_help` | tab list, true/false | Full card only: visible tabs and help sections. |
| `show_title` | true/false | Full card only: `false` hides the card title; Refresh, the cleanup review and the tabs stay. The older `show_header: false` does the same and keeps working. |
| `default_tab` | `overview`, `addons`, `backups`, `files`, `trend` | An explicit value selects the initial Full tab. Otherwise the saved tab or Overview is used. The window a small size opens starts on Overview with the occupancy the small size shows and reads the same sources as the Full card: the Integration on Core / Container; on HA OS / Supervised the Supervisor, with measured history and forecast from the Integration. |
| Legacy `top` | Saved key or `default_tab` | Opens Resources and folders with the measured ranking expanded. |
| Legacy `cleanup` | Saved key or `default_tab` | Opens Overview with a notice about the cleanup review action. It performs no cleanup. |

The small sizes show one summary, for example *Disk · 72.4% · Backups OK, last
05:12*: the used share, then the last automatic backup (or free space without
the Integration). The colour follows the Full card's thresholds: warning at
80 % or a forecast below 60 days, error at 90 %, a forecast below 30 days or a
failed automatic backup.

- **Button** (6 × 1 grid cells, at least 3 columns) and **Tile** (6 × 1, up to 2
  rows): label, value and the Refresh action; on half-width phone cards only the
  value is shown.
- **Compact** (full width, automatic height): the same summary on two lines.
- **Full**: the complete card. From a small size it opens in a dialog that keeps
  focus inside, closes with Esc, the close button or the browser back button and
  shares the small card's current measurement.

Administrators see the card's own measurement; before the first read the last
known values of the Integration entities are shown. With a chosen disk only that
disk is shown; when it is gone, or several disks are measured and none is chosen,
the small sizes say so instead of a value. After an update, until Home Assistant
is restarted, they say *Restart Home Assistant to finish the update* (household
members: *Storage Monitor is being updated*). Household members (not
administrators) see the same summary read from the Integration entities, with
no administrator requests and no *Refresh now*; a tap opens the entity details,
while administrators get the Full card. Without the Integration they see *No
access*. In the Full card household members get the title and a list of those
entities (used share, fill forecast, database size, last automatic backup and
problem state, each opening its details) instead of the administrator tabs,
Refresh and the cleanup review; administrator-only controls are left out, not
shown disabled.

```yaml
type: custom:ha-storage-monitor
variant: button
appearance: pill
```

```yaml
type: custom:ha-storage-monitor
variant: tile
name: NAS
```

```yaml
type: custom:ha-storage-monitor
variant: compact
tap_target: more-info
tap_entity: binary_sensor.storage_monitor_problem
```

`default_tab` applies when a card is created or that setting changes. Title edits
preserve current navigation. Reading a saved tab performs no migration write.
Navigation writes preserve unrelated saved fields. All small sizes share the
selected filesystem, snapshot, original source times and administrator policy
with Full. An invalid or unavailable pair never falls back to another disk.
Account, authority, instance, connection or online-session changes close the
Full dialog and invalidate pending history. Opening Full does not request
Recorder automatically. No variant creates sensors or changes dashboards. The
visual editor sets size, appearance, interactions, tabs and title with Home
Assistant's own form; clearing the size returns to the Full card.

Example for a new card, using existing sensors:

```yaml
type: custom:ha-storage-monitor
variant: compact
default_tab: trend
measured_history:
  used_entity: sensor.disk_used
  total_entity: sensor.disk_capacity
  scope: Home Assistant data filesystem
  same_filesystem: true
```

### What the measured change means

The 7/30-day selector defines the requested window ending at request time. The
delta uses the latest comparable sequence in the returned records, with at least
three pairs. Each pair requires used and capacity at exactly the same Recorder
timestamp. The confirmed filesystem and scope, source IDs and metadata, per-source
units, capacity and chronological order must remain comparable.

An old capacity is not carried forward to pair asynchronous used measurements.
Unknown, unavailable, changed capacity/source/units and conflicting timestamps
split the sequence. Attribute-only updates marked by an older `lc` are not counted
as new measurements. Incorrect input time order or malformed records suppress
comparison. GB and GiB remain distinct and are converted to bytes. A measured
zero change is possible; missing data is never a zero change.

The delta is last used bytes minus first used bytes. Actual endpoint dates, raw
bytes and the count of pairs remain available. The UI always labels this as an
available fragment, not a complete measurement of seven or thirty days.
The delta describes endpoint values, not continuity or a fill-date forecast.

### Why grey intervals can remain instead of steps

The existing `history/history_during_period` contract returns state updates.
Its `lu` is `last_updated`; it does not certify continuous physical sampling.
Even repeated equal values do not prove interval coverage. The adapter therefore
returns real points and unknown intervals, including before the first and after
the last point. No arbitrary gap duration or 100% coverage is assumed.

The segmented step renderer accepts explicitly confirmed measurement intervals,
but this Recorder adapter never manufactures that evidence. A producer with a
documented interval validity and filesystem identity contract is required before
continuous steps can be enabled. There is no YAML override pretending to provide
that evidence.

Sources: [Home Assistant state object](https://www.home-assistant.io/docs/configuration/state_object/),
[history WebSocket implementation](https://github.com/home-assistant/core/blob/dev/homeassistant/components/history/websocket_api.py)
and [state_reported announcement](https://developers.home-assistant.io/blog/2024/03/20/state_reported_timestamp/).
These explain source semantics and do not constitute native QA.

### Kategorie, warianty i historia po polsku

Kategorie z nieznanym rozmiarem mają opis „Nie zmierzono”. Przy mniej niż dwóch
dodatnich zmierzonych kategoriach widoczna jest lista danych. Zero i nieznane
kategorie pozostają widoczne. Inwentarz obliczony z bajtów używa MiB lub GiB.
Pomiary encji są pokazywane w dziesiętnych GB, a pomiar Supervisor w GiB.
Strona Pamięć masowa (w menu Ustawienia → System) liczy miejsce zarezerwowane przez system
plików jako zajęte i podaje rozmiary w GiB z etykietą GB; przegląd karty podaje
tę rezerwę i liczby ze strony Home Assistant, aby dało się je porównać. Przy
integracji status mówi, sprzed ilu minut jest pomiar i kiedy będzie następny
(co 30 minut; Odśwież nie mierzy ponownie). Listy dodatków i kopii zapasowych
pochodzą tylko z Supervisora; w innym trybie zakładki odsyłają do menu Ustawienia →
Aplikacje (w starszych wersjach: Dodatki) oraz do menu Ustawienia → System → Kopie
zapasowe, a *Spróbuj ponownie* pojawia się tylko po nieudanym odczycie Supervisora.

Edytor integracji może zaproponować jednoznaczną aktywną parę zajęte / wolne z System Monitor dla danego systemu plików. Zastosowanie wymaga jawnego potwierdzenia; istniejące ręczne mapowanie ma pierwszeństwo. Para pokazuje oba pomiary, bez wyliczania pojemności, procentu ani historii. Brak, wyłączenie lub kolizja pozostają nieznane.

Stary YAML bez `variant` zachowuje wariant `full`. Karta dodana z listy kart dostaje `compact`. Rozmiary
`button`, `tile` i `compact` (z `appearance: card | flat | pill`) pokazują jedno
podsumowanie, np. „Dysk · 72,4% · Kopie OK, ostatnia 05:12”; dotknięcie otwiera
pełną kartę w oknie. Okno zaczyna od Przeglądu z zajętością, którą pokazuje
mała karta; z integracją czyta zmierzony system plików, jak panel boczny (także
na HA OS). Jawne `default_tab` ma pierwszeństwo. Domownicy bez uprawnień administratora widzą to samo
podsumowanie z encji integracji, bez zapytań administracyjnych i bez „Odśwież
teraz”; ich dotknięcie otwiera szczegóły encji, a administratorzy dostają pełną
kartę. W pełnej karcie domownicy widzą tytuł i listę tych encji zamiast zakładek
administratora, Odśwież i przeglądu porządkowania. Wolne obliczone
z pary encji nie jest trzecim pomiarem. Kategorie Supervisor mają inny zakres
i nie tworzą pełnego bilansu tego systemu plików. Błędna para nie przełącza dysku.

Zakładki to Przegląd, Dodatki (aplikacje) i integracje, Kopie zapasowe, Zasoby i katalogi
oraz Zmierzona historia. Zapisane `top` rozwija ranking zasobów. Zapisane `cleanup`
pokazuje Przegląd i informację o jawnej akcji porządkowania. Odczyt zakładki nie
uruchamia tej akcji. Lista wyboru zastępuje zakładki wyłącznie przy zmierzonej dostępnej
szerokości poniżej 400 px. Przy szerszej karcie zakładki przechodzą do drugiego rzędu
zamiast się przewijać, więc wszystkie są widoczne w całości.

Zmiana w zakresie 7 lub 30 dni wymaga co najmniej trzech porównywalnych par użycia
i pojemności o dokładnie zgodnych czasach. Obowiązują ten sam potwierdzony
system plików, zakres, źródła, metadane, jednostki, pojemność i kolejność czasu.
Starej pojemności nie przypisujemy nowemu użyciu. Stany `unknown`, `unavailable` i zmiany
źródeł dzielą sekwencję. Widoczne są faktyczne daty, liczba par i surowe bajty.
Dostępny fragment nie jest pełnym pomiarem 7 lub 30 dni; brak danych nie jest zerem.

Recorder nie potwierdza pomiarów między zapisami. Szare odcinki pozostają nieznane,
a punkty nie są łączone bez potwierdzenia ciągłości. Nie ma arbitralnego progu
luki, interpolacji, ekstrapolacji, procentu kompletności ani prognozy zapełnienia.
Aktualizacje samych atrybutów z jawnym starszym `lc` nie liczą się jako nowe pomiary.
Szczegóły zachowują UTC i strefę. Zwykły widok używa krótkich lokalnych dat i godzin
zgodnych z profilem Home Assistant.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## Support

If this tool makes your Home Assistant life easier, consider supporting
development:

- [☕ Buy Me a Coffee](https://buymeacoffee.com/macsiem)
- [💳 PayPal](https://www.paypal.com/donate/?hosted_button_id=Y967H4PLRBN8W)

The optional in-card support link is shown only to administrators. Dismiss it in the card or set `show_support: false` in the card configuration.

## License

MIT, see [LICENSE](LICENSE).

## Privacy and data

The card reads available Home Assistant and Supervisor storage information and, when configured, Recorder history for the two selected sensors. Host details, integration lists and backup metadata can identify your installation. Keep diagnostics private and redact host names, paths and identifiers before sharing.

See [SECURITY.md](SECURITY.md) for safe vulnerability reporting and [NOTICE](NOTICE) for licensing notices.
