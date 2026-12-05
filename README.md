# Storage Monitor

![Storage Monitor — disk, database and backup usage](banner.png)

Inspect Home Assistant host disk usage and the storage sizes the Supervisor
actually exposes — backups and, on some installations, add-ons. Add the card to read Supervisor data directly. Optionally select existing
Recorder sensors to explore measured storage history for the last 7 or 30 days.

[![Version](https://img.shields.io/github/v/release/MacSiem/ha-storage-monitor)](https://github.com/MacSiem/ha-storage-monitor/releases) [![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

## How it works

**It reads automatically when you are an administrator and the installation
has the Supervisor.** The card needs no configuration:

1. **Disk gauge from Supervisor.** On load it calls the Supervisor API
   (`supervisor/api` → `/host/info`, `/os/info`) for total / used / free disk
   space, hostname and OS version. The usage ring is host-wide. The
   category chart includes measured sizes only and does not claim to
   account for all used disk space.
2. **Real sizes where the API provides them.** Backups get their actual size
   from `size_bytes` in `supervisor/api` → `/backups`. Add-ons get their actual size from
   `supervisor/api` → `/addons` plus a per-addon `/addons/{slug}/info` call
   (first 30 installed add-ons). The automatic refresh reads the add-on list
   every time but reuses each add-on's details for up to 15 minutes (until its
   version changes); the ⟳ Refresh button reads all details again. Where a real
   size isn't available, the card shows `N/A` rather than inventing a value.
3. **Clear unavailable and estimated values.** The recorder database size is
   not exposed by the `recorder/info` WebSocket call in current Home
   Assistant, so the card shows `N/A` instead of inventing a value. The
   config/`www`/`.storage`/`media`/`share` values on the Files & Folders tab
   are `N/A`; this browser card cannot measure directory sizes, including
   `/backup` and `/addons`. Backup inventory can include remote locations.
   Integrations are counted via `config_entries/get`, without assigning
   imaginary byte sizes. Partial add-on and backup totals are labelled.

### What is automatic vs. manual

| Automatic | Manual (optional) |
|---|---|
| Disk gauge + category breakdown on load | Nothing required to start |
| Real backup and add-on sizes from Supervisor | Switching between the 7 tabs |
| Refresh after 2 minutes on the next HA update | Manual refresh (⟳ button) |
| Measured capacity and review prompts | Reviewing backup retention or stopped add-ons in HA |
| Current measurements and their read status | Selecting two recorded sensors and refreshing measured history |

## Screenshots

| Light | Dark |
|---|---|
| ![Overview, light theme](docs/screenshots/card-main-light.png) | ![Overview, dark theme](docs/screenshots/card-main-dark.png) |

| Recorded history, light | Recorded history, dark |
|---|---|
| ![Measured history, light theme](docs/screenshots/card-history-light.png) | ![Measured history, dark theme](docs/screenshots/card-history-dark.png) |

*Version 4.2.0 rendered in Chrome with synthetic Supervisor and Recorder data.
The history example includes a missing measurement, a measured zero, a capacity
change and distinct GB/GiB units. Unknown categories remain N/A. Dark mode follows
your Home Assistant theme. All seven tabs remain available on narrow cards.*

## Dashboard transition

After a transition period, the current Storage Monitor Dashboard listing will be
removed from the catalog and its successor will be an Integration. Continue to
update this Dashboard card through HACS as usual; the card, its resource URL and
settings remain. The date and migration instructions will be announced later.
Administrators can dismiss the notice in the card.

Po okresie przejściowym obecny wpis Storage Monitor Dashboard zostanie wycofany
z katalogu, a jego następcą będzie Integracja. Aktualizuj kartę w HACS jak
zwykle; karta, adres zasobu i ustawienia pozostają. Termin i instrukcję migracji
podamy później. Administrator może ukryć komunikat w karcie.

## Installation

Requires Home Assistant 2025.2 or newer. Storage measurements require an
administrator account on Home Assistant OS / Supervised for Supervisor measurements.
Core / Container installations display the Supervisor requirement for those views;
Measured history can still read existing sensors when Recorder and History are enabled.

1. Open HACS and search for **Storage Monitor** (category **Dashboard**).
2. Download the card and reload your browser.
3. Add a card of type `custom:ha-storage-monitor`. In YAML mode, register
   `/hacsfiles/ha-storage-monitor/ha-storage-monitor.js` as a module resource.
   Keep exactly one Storage Monitor resource; remove an older manual duplicate.

## Quick start

```yaml
type: custom:ha-storage-monitor
```

No options are required for current Supervisor measurements.

### Optional measured history

Open the card's visual editor and select **Used sensor** and **Capacity sensor**.
Both must already exist, have the `data_size` device class and be recorded by
Recorder. Give the filesystem a clear name and confirm that both sources measure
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

In **Measured history**, choose 7 or 30 days and select **Refresh history**.
The range ends at the time of the request. Select a plotted point, use the
previous/next buttons or switch to **Data** to inspect the same recorded event.
Dates follow Home Assistant's time zone; details also include UTC, the source
entity, original value and unit, and exact bytes. The plot uses GiB for both space
measurements. Decimal units such as GB and binary units such as GiB are converted
separately.

A cross marks a missing value outside the value axis; zero remains a measured
zero. Capacity changes have a Δ marker. Events are not connected or interpolated,
and the card makes no forecast. Recorder coverage and retention remain unknown:
a successful read does not prove a complete 7- or 30-day history. Requests are
split into daily intervals; client inspection stops at 12,000 records or 2,400
events and labels the result partial. Data pages show 50 events at a time.

### Refresh results

The result remains visible after refreshing. **Success** means the supported
sources were read; unsupported size measurements remain `N/A`. **Partial** means
some requested data is missing or malformed. **No data** means no measurements
were returned or Supervisor is unavailable. **Error** reports a failed read without
showing private server details. **Not checked** is shown while the first read or a
manual refresh is pending; the previously loaded values stay on screen meanwhile.
The automatic refresh keeps the current view and result, shows progress only on
the ⟳ Refresh button and updates the content only when the values changed.
After a connection or account change, refresh explicitly to obtain a current
result. Cleanup suggestions are advisory and never delete backups or files.

### Optional sidebar panel (`configuration.yaml`)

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

## Automations

The card is a display only: it creates no entities, services or events, so
automations cannot use its values. Use the disk sensors Home Assistant already
provides instead:

- **Home Assistant Supervisor** integration (HA OS / Supervised): the *Home
  Assistant Host* device has *Disk free*, *Disk used* and *Disk total* sensors.
  They can be disabled by default; enable them under **Settings → Devices &
  services → Home Assistant Supervisor**.
- **System Monitor** integration: *Disk usage* (%), *Disk free* and *Disk use*
  sensors for a chosen mount point, for example `/`.

The entity IDs below are examples; copy the real ones from **Settings →
Entities**, because they depend on your language and installation.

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
  size/`N/A` list (Backups, Database, Add-ons, Integrations, System & Other).
- **Add-ons & Integrations** — every installed add-on with available measured
  size/status/version, and config entries with their setup source and status. Setup source
  does not identify Core versus HACS provenance; storage remains N/A.
- **Backups** — each backup with measured `size_bytes` when available, date
  and type from Supervisor.
- **Files & Folders** — known paths with `N/A` because this card does not
  measure directories: `/config`, `/config/www`,
  `/config/custom_components`, `/config/.storage`, `/backup`, `/addons`,
  `/ssl`, `/media`, `/share`, sortable by size or name.
- **Top Consumers** — the 10 largest items ranked across backups, add-ons
  (real sizes only) and the recorder database.
- **Measured history** — recorded used space and capacity over 7 or 30 days,
  interactive Chart/Data views, exact source details and marked gaps/capacity changes.
- **Cleanup** — measured capacity warning and prompts to review backup
  retention or stopped add-ons; no deletion is performed.

## FAQ

**Do I have to configure anything?**
Current Supervisor measurements need no configuration. Measured history is optional: select two existing recorded sensors for the same filesystem in the visual editor.

**Why does it say "Requires Home Assistant OS / Supervised"?**
The card needs the Supervisor API (`supervisor/api`) for disk, add-on and
backup data. This is only available on Home Assistant OS or Home Assistant
Supervised installations — Home Assistant Container/Core setups don't expose
it. The Supervisor views show this notice; Measured history remains available
with configured Recorder sources.

**Are the sizes exact?**
Backup and add-on sizes come from the Supervisor API when it provides an
unambiguous measurement. Missing values show `N/A`, and incomplete totals
are labelled partial. The recorder
database size is shown as `N/A` because Home Assistant's current
`recorder/info` response does not expose it. The Files & Folders tab is a
path inventory, not a filesystem scan; host disk usage cannot be allocated
to these categories reliably from the available API data.

**Does this send data anywhere?**
No. Everything runs locally in your browser against your own Home Assistant
instance — no telemetry, no analytics, no CDN-hosted assets. The only
outbound links are the optional Buy Me a Coffee / PayPal buttons and GitHub
install links, which only open if you click them.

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
