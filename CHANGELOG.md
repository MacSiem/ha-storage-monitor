# Changelog — Storage Monitor

## 5.4.7 (2026-12-24)

**Fixed**

- The time-to-full forecast no longer starts from zero after a short Home Assistant restart (up to 90 minutes between two samples, same disk size).
- On Home Assistant OS and Supervised with the integration running, a card with the automatic data source now shows the integration's measured history and fill forecast on the **Measured history** tab, naming the filesystem, while the other tabs keep the Supervisor view; before, the tab asked for sensors. The window opened from a small card does the same.
- History measured by the integration now loads when you open **Measured history**, and again after you change the range or the disk; before, you had to select **Refresh history**. In the window opened from a small card it also stays on screen; before (also in 5.4.6), the next change in Home Assistant removed it.
- **Measured history** with many measurements now opens much faster; before, it could freeze the browser for two seconds.
- The note that compares the card with *Settings → System → Storage* now says at what time its numbers were read.
- When an integration or add-on list is missing, the card says plainly what happened and where to find the list.
- Messages that mention HACS also name *Marketplace*, as Home Assistant 2026.11 and newer call it.
- After the integration is unloaded, the card's requests answer that Storage Monitor is not loaded and what to do, also in Polish. The two actions give the same advice.
- A full disk no longer stops the measurements: Storage Monitor keeps measuring, tries to save again every 30 minutes and with Refresh, and a Repair says that the history cannot be saved and to free space. It disappears when saving works again.
- When the Home Assistant clock is behind the saved history at start, the integration waits and starts by itself once the clock is right. History saved by a newer version is kept unchanged and has its own Repair.
- When the integration is not loaded, disabled or not set up, every card size says which it is and what to do (household members: ask an administrator), without buttons that cannot work. While Home Assistant is starting the card says only that, and it shows the data by itself as soon as the integration is ready. The card file is also served when the setup failed. While the card asks again, the reason stays on screen, and it asks ever more rarely.
- After the integration is removed and added again, a card whose settings name the old entry uses the new one by itself. With the automatic disk choice it shows the only disk. A disk chosen in the card settings has to be chosen again: the card says so and never shows another one instead.
- No card size shows another disk than the chosen one. When the chosen disk is gone, or several disks are measured and none is chosen, the small sizes say so instead of showing the fullest disk; household members read the reason without instructions for an administrator. For this the disk sensors have a new attribute `source_uuid`.
- A household member's small card is red also when the chosen disk will be full within 30 days, and only for that disk. For this the Problem sensor has a new attribute `disk_critical_sources`.
- When the card is already new but Home Assistant has not been restarted after the update, the small sizes no longer say that the chosen disk is not available: they say *Restart Home Assistant to finish the update* (household members: *Storage Monitor is being updated*).
- A request that Home Assistant never answers, also for the measured history, no longer blocks the card until the page is reloaded: after 15 seconds, or when the connection changes, the next one can be sent, and a late answer is ignored.
- Each disk has its own notification, so a second full disk is announced too. A disk notification ends below 88 % used and at 33 days or more until full, not at every small change around the limit; an unknown forecast alone does not end it, but freed space or a bigger disk does, and the text then gives the last forecast recalculated for the space that is free now. With *disk almost full* switched off, the early warning stays also below 30 days.
- After a restart an ongoing problem returns to the Home Assistant notifications silently. A notification you closed stays closed until the problem ends, also when the disk is too full to save it: Storage Monitor checks that the file was written and tries again every 5 minutes until it is. A write that hangs and ends only after a reload no longer replaces the newer memory. Turning the notification off, or disabling or removing the integration, takes it down.
- A phone that does not accept the message is tried again after 5, 15 and 60 minutes, then no more for that problem until its notify service goes away and comes back. A phone whose service is missing gets the message when it appears. The other phones are not notified again, and a reload during a slow message does not send it twice.
- The options can be saved while a selected disk is unplugged: it stays selected, marked *(not available now)*, and keeps its history. A network disk that does not answer is given up after 10 seconds and no longer holds up the other disks or the unloading.
- Percentages and days until full are always rounded down, so no text shows a limit that has not been reached. Percentages have one decimal everywhere. Days have one decimal in the sensor and in the administrator's card; the notification and the household list show whole days (one decimal below one day).
- A very long disk name no longer makes the top of the full card wider than the card.
- The overview calls a measured disk *Filesystem*, not *Host*.
- After you restore the integration's files from a backup while Home Assistant runs, the notification memory is read too: phones do not get a known problem again and a closed notification stays closed.
- The test notification gives up on a phone that does not answer within 30 seconds. Before, it blocked the action and the saving of the options, and the next phones got no test.
- Sizes in the card use the decimal separator of your language (Polish: *536,7 GB*), as percentages already did.
- While several disks are measured and none is chosen, the full card only asks for the disk; it no longer also says that the first forecast needs a day of readings.
- An entity named in the card's YAML (for a tap, hold or double tap) that no longer exists is named on the card with how to fix it.
- Every error of the integration has its own sentence in the card, in English and Polish. Household members no longer read instructions that only an administrator can follow, and Polish texts name pages as *w menu Ustawienia → …*.
- The small sizes use the warning and error tint of the shared card layout, so their text stays readable.
- A setup that fails no longer leaves parts of the integration running or the card resource changed.
- Add-on and integration states, ranking numbers, category labels, notes and the active tab have stronger contrast in the light and dark theme, so they are easy to read.
- The time-to-full estimate is calculated once for each new measurement and then reused. Before, every read of every sensor calculated it again for all disks, and with several disks Home Assistant warned that an update took too long.
- A phone or computer whose clock is wrong no longer shows a fresh reading as too old or unavailable: the age of an Integration reading is counted on the Home Assistant clock.
- A household member whose card opens while the integration is disabled no longer reads that it is not set up: the card waits for Home Assistant's answer and then says why there is no data.
- On a Polish card add-on and integration states, how an integration was added and the backup type are Polish words instead of codes such as *started*, *loaded* or *partial*. English shows the codes without underscores. The tab is now called *Dodatki (aplikacje) i integracje*.
- The card builds the date and number formats once, not with every state change in Home Assistant.
- A damaged notification memory is no longer overwritten without a trace: the file is kept with `.corrupt` in its name and the log says so. If it cannot be read for a moment, nothing is sent or written until it can. A file restored while the integration runs is read too, also an older one. A reload while the file cannot be read no longer sends a message twice, and a new serious problem is announced even when an older one was waiting for a phone. Removing the integration also removes the `.corrupt` copies.
- A disk that is unselected in the options and selected again gets its old ID, sensors and history back. Before, it got new sensors ending in `_2`, and the old ones stopped. Nothing is deleted: if you already have such a second set, the present one goes on.
- A disk that comes back under another device number (USB plugged in again, network share mounted again) keeps its ID and history, and the forecast starts again. A network share or a disk with the same filesystem ID may change its size. Another disk in the same place does not get the old history; the README says how far this can be recognised. Up to 128 unselected disks are remembered (before: 32), and the log names a forgotten disk that still had history or sensors.
- One slow disk no longer makes the other disks miss every second measurement, and readings a few seconds early or late no longer lower the coverage of the forecast.
- The history is prepared and checked outside the main loop of Home Assistant, so a long history does not hold it up.
- When the clock of the phone or computer is corrected while the card is open, the card reads again at once. All ages and times in the card now use the Home Assistant clock, also the last backup and the first forecast.
- A household member without a connection reads *Offline* instead of *Loading…*. When Home Assistant does not answer whether the integration is running, the card says that, not *Administrator only*.
- On Home Assistant OS and Supervised a complete reading now says *Success*. It always said *Partial* as soon as one add-on was installed, because the card looked for add-on sizes where Home Assistant does not give them, and on Supervised because there is no system version.
- The size of each add-on is shown again. When an administrator opens the list of add-ons, the card asks the Supervisor for the measurement of *Settings → System → Storage* and sorts the add-ons by the size of their data. It can take several minutes; it runs once for all cards, never in the background, and the result stays until Refresh. It needs Home Assistant 2026.1 and Supervisor 2025.08.2 or newer; otherwise the card says why there are no sizes.
- After Home Assistant OS is installed again and a backup restored, or after a move to another disk, the disk with the Home Assistant configuration keeps its ID, sensors and history, and is measured at once, and so do the other folders on it, such as `/media` and `/backup`. An image of Home Assistant that writes filesystem IDs differently does not stop the measurements either.
- When another disk is in the place of a selected one for good, the card says so and what to do in the options, instead of only *unavailable*. A disk or network share that is only not mounted, so that the folder under it shows, stays *unavailable* and keeps its ID; the card says what to do when it does not come back. Submitting the options with no place selected says to select at least one, instead of *Source changed*.
- A small card of a disk that cannot be read says *Unavailable* instead of *Waiting for a measurement*, for an administrator and for a household member. An administrator's card says *Another disk* when a different one is in its place.
- Before the first measurement a small card says *Waiting for data*, which fits on a narrow tile.
- On narrow cards the explanations for household members use the whole width, a tile shows a long name in two lines, the labels in the overview start at one line, and small parts of the size bar have no cut-off icon.
- After the phone slept, the age of the data is no longer shown too short; the card asks again at once.
- A held Enter or space bar or a double tap counts once: it no longer closes the full card that it opened, and in *Add to my dashboard* it no longer adds and removes the card. The focus stays in the window while saving and returns to the button that opened it.
- The history chart is one stop for the Tab key, and the arrow keys move between the measurements. Before, Tab went through every one of them.
- The measured history stays readable with many measurements (also in 5.4.6): the capacity is a thin line instead of a black band of squares on every sample (a mark stays where it changes), the selected measurement has a small ring inside the chart instead of a large circle, and *Missing values* appears only when a value is missing.
- A value that was not measured is called *Not measured* everywhere (before also *N/A*), and the description of the categories no longer touches the first frame.
- Polish texts say *pulpit* instead of *dashboard*, and English texts say *Add-ons* everywhere.

**Changed**

- Going back to 5.4.6: it cannot read the new notification memory, so a problem that still lasts is sent to phones once more. The history, the selected disks and their sensors stay; when 5.4.6 saves its options, it forgets which disks were unselected before.
- The *custom_components* folder is now described as *Custom integrations* (before: *HACS Components*).
- Updated the card sizes: warning and error states tint the card background, the compact size keeps its height, and a cut-off name shows in full on hover.

## 5.4.6 (2026-12-16)

**Added**

- Notifications out of the box: with the Integration, Home Assistant shows one notification when a disk is almost full (at least 90 % used or full within 30 days) or an automatic backup has failed. It names the filesystem and the measured values, says what to do, follows the Home Assistant language (English or Polish) and disappears by itself when the problem is gone. A backup that is still running does not count, and a restart does not announce the same ongoing problem again.
- In the Integration options (administrators): each notification on or off (both on by default), an earlier warning *the disk will fill up within N days* (off by default, N = 60), notify services such as phones to receive the same message (a missing service is skipped with a warning, an error on one phone does not stop the others) and *Send a test notification after saving*. The action `ha_storage_monitor.send_test_notification` sends the test from a script.
- Repairs with the cause and what to do, only where you have to act: the saved history cannot be read or saved (the file is kept unchanged), or the Recorder database size cannot be measured (an unsupported database, or the size query failing repeatedly). They disappear when the problem is solved.
- When a value is unknown the card says why and what to do, in English and Polish, instead of a dash or a missing row: the forecast is collecting data (since when and when the first estimate can come) or the disk is not filling up, the Recorder is off or still starting, the database cannot be measured, no automatic backup yet, and which problem the Problem state means.
- The *days until full* sensor has a new attribute `collecting_since`.

**Fixed**

- Since 5.4.0 the integration did not start on older Home Assistant versions, including 2025.2 (the refresh action used an option that Home Assistant added later). It starts again on every supported version; the refresh and test actions still accept only administrators, automations and scripts.
- The size picker next to *Add to my dashboard* showed the sizes in English (for example *Compact*) on a Polish card. They now use the same names as the card editor: Przycisk, Kafelek, Kompaktowa, Pełna.
- On a wide full card the tab bar no longer scrolls sideways or cuts a label (for example *Zasoby i katal…*): the tabs move to a second row, so all of them, including *Measured history*, are visible in full in English and Polish. Below 400 px the tab select is used as before.
- Polish texts no longer use English words: *system plików* instead of *filesystem* (for example *Niedostępne dla wybranego systemu plików*) and *dodatki* instead of *addony*. English texts name the full menu path *Settings → System → Repairs*.
- The Add-ons and Backups tabs no longer say *Use Refresh to retry* where Refresh cannot load the list. With the Integration or a sensor pair they say that the card reads only the disk and where Home Assistant lists them (*Settings → Apps*, *Add-ons* in older Home Assistant, and *Settings → System → Backups*); without a Supervisor they say there are no add-ons. *Try again* is offered only when the Supervisor read failed.
- With the Integration, Refresh showed the same value without saying why: the status now says how old the sample is (for example *Measurement from 12 min ago*) and when the next one is due; filesystems are still sampled every 30 minutes.
- The overview explains why *Settings → System → Storage* shows other numbers for the same disk: Home Assistant counts the space reserved for the system as used and gives sizes in binary units labelled GB. The card names the reserved space and the percentage and free space that page shows.
- The Add-ons and Backups tabs explain a list the card cannot read once, in a spaced note, without empty *Add-ons (N/A)* and *Integrations (N/A)* headings or a second *Integration list unavailable* message; an integration list that was read is still shown. The Polish card no longer shows *N/A* or *unknown*: values not read say *Nie odczytano*, sizes not measured *Nie zmierzono*, and an estimated integration size *nie mierzony (Home Assistant go nie podaje)*. The Files tab reads *Nie odczytano wykrytych integracji* and continues in lower case after a dash (*— to lista ścieżek*). Counts use the Polish plural forms (*1 wykryta integracja, 2 wykryte integracje, 5 wykrytych integracji*; *1 dodatek, 2 dodatki, 5 dodatków*; *1 dzień, 2 dni, 1,5 dnia*), and English says *1 day*. The notifications do the same: *zapełni się za około 1 dzień* instead of *1 dni*, *expected to be full in about 1 day*.

**Changed**

- Household members read a short note that values are read automatically and which views are for administrators.
- Tapping Refresh twice while a read is running sends one read instead of two.
- Household members see the Storage Monitor values named in their own language, also when the Home Assistant server uses another one (for example *Rozmiar bazy danych* instead of *Database size*). Filesystems keep their mount name, such as */config — zajęte*, and a name you gave an entity yourself is kept.
- The overview no longer shows *System: N/A*. When the system version is not known, it says why (the integration and sensor entities do not read the operating system, or the Supervisor did not return it) and where to find it. A Supervised install shows its host system.

**Unchanged**

- Entity IDs, unique IDs and the `reasons` codes of the Problem sensor (`disk_critical`, `backup_failed`) stay the same, so automations keep working. The measured history file is not changed; notification memory has its own small file.

## 5.4.5 (2026-12-07)

**Changed**

- Nothing to migrate. A Dashboard (card-only) install from HACS keeps working and keeps getting updates; adding the integration is optional and needs no further steps.
- With both installed, the card loads from exactly one of them: the newer copy, and the integration's copy when both have the same version. The integration settles this at start-up and again whenever dashboard resources change, so removing, updating or downloading the Dashboard entry again in HACS needs no restart and no repair. A resource is switched in place (same entry), and only at the integration's own path, `/hacsfiles/ha-storage-monitor/ha-storage-monitor.js` or `/local/community/ha-storage-monitor/ha-storage-monitor.js`; copies at other paths are left as they are.
- On a storage-mode dashboard the integration now serves the card through one dashboard resource instead of an extra frontend module.
- With YAML-managed resources nothing is edited; the integration adds the card as a frontend module when the resources list no copy that can load, also after the Dashboard entry is removed while Home Assistant runs.
- Removing or disabling the integration hands the card back to the Dashboard entry if it is still installed, instead of removing the resource.
- The sidebar panel loads the same card module as the dashboards.

**Removed**

- The repairs *Switch the Storage Monitor resource* and *Add the Storage Monitor card resource*. Existing ones are removed when Home Assistant starts.
- The migration notices in the card. Without the integration and without Supervisor (Home Assistant Container or Core) the card states neutrally that the integration or a selected sensor pair measures disks there.
- The README migration steps, replaced by *Nothing to do when you update*.

## 5.4.4 (2026-12-07)

**Changed**

- Moving from the Dashboard install to the Integration has no downtime: the repair **Switch the Storage Monitor resource** in Settings → Repairs points the existing HACS resource (`/hacsfiles/ha-storage-monitor/…` or `/local/community/ha-storage-monitor/…`) at the integration's copy in place, so cards never lose their module, and afterwards removing the Dashboard entry in HACS deletes only its files. Nothing changes until you submit the repair, and the repair no longer asks you to delete the resource first. A duplicate next to the integration's resource is removed; copies at other paths and YAML-managed resources are left to the administrator, and the repair says so. An outdated `?v=` on the integration's resource is updated at start-up, and removing the integration also removes its resource.
- Migration notices for administrators at the top of the Full card. With the integration installed and a copy of the card still loading from outside it, the notice names that copy and points to the repair in Settings → Repairs. Without the integration, a separate notice says that HACS installed only the card, that the card keeps working, and links to the README migration steps. Each notice is in English or Polish, has a × in its corner and is closed separately, remembered in that browser. Household members (non-admin users) see neither.
- The README explains how to migrate from the Dashboard install with no downtime, or through HACS only with a short break until the integration is added; card settings and the card's preferences in the browser carry over.

**Fixed**

- Without the integration and without Supervisor (Home Assistant Container or Core), the card no longer says *Requires Home Assistant OS / Supervised* or *No capacity source was found*, and a small card no longer waits for a measurement that cannot come. Administrators read that the Storage Monitor integration is not installed and how to add it, or to select a sensor pair. Household members see that the integration is not set up instead of a request to sign in as an administrator.

## 5.4.3 (2026-12-07)

**Fixed**

- The window a small card opens and the sidebar panel no longer show *Error · The filesystem measurement is unavailable* at random. A measurement was refused when Home Assistant's clock ran even a few milliseconds ahead of the browser's. A difference of up to 5 minutes is now treated as normal; only a clearly future time is still refused. The same applies to the fill forecast and to *Backups OK*.
- A running automatic backup no longer turns **Problem** on with `backup_failed`, so the card no longer goes red for the few minutes of the daily backup. A backup that really failed is still reported as soon as it has finished.

**Documentation**

- HACS lists Storage Monitor as a **Dashboard**, so installing or updating it through HACS does not install the Integration. The README now explains how to install the Integration manually from the release archive until the HACS listing changes.

## 5.4.2 (2026-12-07)

**Fixed**

- The window that a small card such as **Dyski** opens now starts on **Overview** with the occupancy the small card shows. With the Integration it reads the measured filesystem, as the sidebar panel does: the filesystem selector, used space and the fill forecast, also on HA OS. Before, it opened on **Measured history**, which showed nothing until you refreshed the history and, without configured sensors, only said to choose sensors in the card editor. Cards added from the card picker or with **Add to my dashboard** in the sidebar panel no longer fix the first tab to Measured history. A `default_tab` set in YAML is kept.

**Changed**

- Button and Tile use your theme's card shadow, like Bubble Card's buttons next to them. Themes without one keep no shadow.

## 5.4.1 (2026-12-07)

**Changed**

- Household members who are not administrators no longer see administrator-only controls in the Full card. The **Refresh** button, which did nothing for them, the greyed-out **Review cleanup options** and the five tabs, which only said that an administrator is needed, are hidden. Instead the card lists the Storage Monitor entities they can read: used space per filesystem, the fill forecast (if you enabled it), the database size, the last automatic backup and the problem state. Tapping a row opens its details. Without the Integration they see a note that an administrator account is needed. Administrators see no change.
- New Full card option `show_title: false` hides only the card title; Refresh, the cleanup review and the tabs stay. Cards that use `show_header: false` keep working as before.

**Fixed**

- The dialog a small card opens is now titled with the small card's name, for example **Dyski**, instead of the Full card's title. Screen readers now also start the button's description with that name.
- When the measurement refreshes while the dialog is open, closing it returns focus to the small card instead of the top of the page.
- On phones the **Storage Monitor** sidebar panel now shows Home Assistant's toolbar with the menu button and the title, so you can open the sidebar without the browser's back button. The card inside then leaves out its own title, so it is not shown twice; Refresh and the cleanup review stay. The panel looks the same as before on wider screens.

## 5.4.0 (2026-12-06)

**New**

- Card sizes for dashboards: `variant: button`, `tile` and `compact` with `appearance: card | flat | pill`, an optional `name` and `icon`, tap / hold / double-tap actions and the *Refresh now* quick action. Button and Tile can be a quarter-width card (at least 3 grid columns). They show one summary, for example *Disk · 72% · Backups OK, last 05:12*, coloured by the Full card's thresholds.
- A tap opens the Full card in a dialog that keeps focus inside and closes with Esc, the close button or the browser back button.
- Household members (not administrators) see the small sizes from the Integration entities, without any administrator request; a tap opens the entity details.
- Integration entities: `binary_sensor.storage_monitor_problem` (disk at the error level or a failed automatic backup), used share per filesystem, Recorder database size, last automatic backup and a *Refresh now* button. Diagnostics hold counts and codes only.
- Administrator action `ha_storage_monitor.refresh` measures now and can return the current values; the 30-minute sampling is unchanged.
- Full card options `tabs`, `show_header` and `show_help`. The visual editor uses Home Assistant's form for size, appearance, interactions, tabs and title; clearing the size returns to the Full card.

**Fixed**

- The Recorder database category no longer always reads "Not measured": with the Integration it shows the measured database size (the same estimate as Home Assistant's System information), and after a restart the last size is kept until the Recorder has started.

**Unchanged**

- Cards without `variant` render the Full card exactly as in 5.3.0. Existing `tile` and `compact` cards keep their settings and now use the new small layout.

## 5.3.0 (2026-12-06)

Storage Monitor is now also a Home Assistant integration. The dashboard card stays the same card; the integration is optional and adds measured history for filesystems that Home Assistant itself can see.

**New**

- Optional integration (Settings → Devices & services → Add integration → Storage Monitor). Setup needs no input: the filesystem that holds the Home Assistant configuration is preselected, and you can add others. It measures used and free space every 30 minutes, keeps that history locally and shows a fill estimate once there are enough comparable measurements (at least about a day); before that the estimate is shown as unknown, never guessed.
- Optional "days until full" sensor per filesystem, for example `sensor.storage_monitor_config_full_in_days` in every language (off by default; it follows normal entity permissions, so household members may see it) and an administrator-only sidebar panel (on by default). Both can be changed in the integration options.
- Full, Compact and Tile card variants and an optional starting tab. Existing cards without a variant stay Full; Compact opens a Full view.
- On Core / Container installations the card can show current capacity from two existing sensors you confirm measure the same filesystem. With the integration installed, the card editor can suggest a matching System Monitor sensor pair; you confirm it before it is used.
- The integration's history and status are available only to active administrators.

**Changed**

- With the integration as the data source, the filesystem choice and fill forecast appear below the card title, and the title buttons use the normal text size.
- On narrow cards the add-on, integration, backup and resource tables list each row as a block with labelled values instead of cutting off columns.
- Five tabs: Overview, Add-ons & integrations, Backups, Resources and folders, Measured history. "Top consumers" moved into Resources and folders; cleanup is now the explicit "Review cleanup options" action above the tabs and still never deletes anything.
- Sizes are labelled in the units the source uses (GiB/MiB for Supervisor values, GB for sensor values). Folder and integration size estimates and the double-counted "System & Other" remainder are gone; unmeasured values say so.
- The local backup total counts only copies known to be local; remote or unknown backup locations no longer inflate it.
- Everything from 4.2.2 is kept: the automatic refresh does not show a spinner or reset scroll, focus or open sections (now also when the data comes from the integration), add-on details are reused for 15 minutes, and the theme is only re-read when the Home Assistant theme changes.

**Upgrading from the 4.2.x dashboard card**

- If you only use the card, nothing is required. Cards and their settings keep working without the integration, reading the Supervisor as before.
- On Home Assistant OS and Supervised, cards with the automatic data source keep the Supervisor view (host disk, add-ons, backups) also after you add the integration. To show the integration's measured filesystem in a card, choose the integration as the data source in the card editor; the integration's own panel always uses it.
- If you add the integration, it serves the card itself, but only when no other Storage Monitor card resource exists. When it finds the 4.2.x resource (for example `/hacsfiles/ha-storage-monitor/ha-storage-monitor.js`), it keeps using that copy, never loads a second one and opens a repair in Settings → System → Repairs. Remove only the old Storage Monitor resource in Settings → Dashboards → Resources, submit the repair and refresh the browser. Your cards and their configuration are not changed; the integration never edits or deletes resources.
- If your dashboard resources are managed in YAML, the integration does not add the card; a repair shows the URL to put in place of the old resource (`/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.3.0`, type module).
- Removing the integration removes only what it added (its card module and panel). The measured history file is kept so that adding the integration again does not lose it.

**Known limits**

- The integration measures filesystems as the Home Assistant process sees them. On Home Assistant OS that is the Home Assistant container's view (for example `/config`, `/media`, `/share`), not the whole host disk and not add-on data; a NAS appears only if it is mounted into Home Assistant. It has been tested in Home Assistant containers, not yet on a Home Assistant OS installation.
- The current Supervisor API does not report add-on disk usage and Home Assistant does not report the Recorder database size; both stay "Not measured".
- History starts when the integration is first set up; earlier usage is not backfilled.

## 4.2.2 (2026-12-05)

- The automatic refresh every 2 minutes no longer replaces the card with a loading spinner. Current values, scroll position, focus and the selected tab stay in place; progress shows only on the Refresh button, and the content changes only when the values changed. Manual Refresh also keeps the loaded values visible.
- Reduce Supervisor load: the automatic refresh reads the add-on list each time but reuses each add-on's details for up to 15 minutes (until its version changes). Refresh reads everything again.
- The Measured history tab is no longer redrawn by the storage refresh.
- Faster updates: the theme is checked only when the Home Assistant theme changes, not on every state update.
- The card picker shows one correct description of what the card displays.
- The visual editor reports the title and filesystem scope after you pause typing or leave the field, instead of on every keystroke.
- Tabs and grids follow the card's own width, so a narrow card in a Sections dashboard on a wide screen gets the compact layout.
- README: consistent HACS path for the optional sidebar panel and a new section on automations with disk sensors.

## 4.2.1 (2026-11-26)

- Inform administrators in Polish or English about the planned Dashboard catalog retirement after a transition period and its Integration successor. The notice can be dismissed; existing cards and settings remain.

## 4.2.0 (2026-10-13)

- Add measured storage history for the last 7 or 30 days from two existing Recorder sensors selected in the visual editor. Used space and capacity keep their original source, timestamp and units. Missing measurements and capacity changes remain explicit.
- Offer interactive Chart and Data views for history and measured categories, with keyboard selection, exact byte values and paginated history records. No interpolated values or storage forecasts are created.
- Preserve all seven tabs on narrow cards, using a labelled selector when the available width is small. Enlarge controls and preserve editor focus and configuration fields.
- Show persistent, translated refresh results: Success, Partial, No data, Error and Not checked. Reject malformed records without exposing raw server errors.
- Discard stale reads when the connection, account, permissions or Home Assistant instance changes; retain valid pending reads across language updates in the same context.
- Improve the light-theme contrast of partial-result labels.

## 4.1.16 (2026-10-06)

- Preserve loaded content after configuration edits and restore the selected tab after reload, including invalid-state recovery and accessible selection.
- Clear cached storage data when administrator authority or account changes, and cancel stale work when the card detaches. Recheck authority and load fresh data when Home Assistant reconnects the existing card after dashboard editing.
- Distinguish missing Supervisor, permission denial and temporary connection failures; unavailable inventories never appear empty.
- Show measured values, explicit zero, N/A and partial totals honestly. Backup and add-on totals are not presented as directory measurements, and free disk space is never inferred.
- Show the Home Assistant / Supervisor source and time of the last successful read. Use the supported config-entry API without guessing Core/HACS provenance or entry source.
- Translate tabs, data labels, cleanup guidance, support and editor title into Polish or English using the Home Assistant language, while retaining the selected tab and sorting.
- Keep support administrator-only and preserve dismissal for the card session when browser storage cannot save it.
- Avoid duplicate initial reads. Cleanup remains advisory and never deletes data.
- Correct HACS discovery, resource registration and measurement limitations in the installation guide.

## 4.1.15 (2026-09-01)

- Removed the fixed six-row Sections allocation so the card's grid boundary follows its dynamic tab content height.
- Added a regression check that prevents a fixed row constraint from reintroducing cross-card overlap.

## 4.1.14 (2026-09-01)

- Fixed the Overview gauge overflowing narrow Home Assistant Sections while the browser viewport remains wide.
- Responsive rules now follow the card's own container width; long host and OS values wrap inside the card instead of crossing its boundary.
- Removed the remaining owner identifier from the public screenshot fixture and aligned README wording with unavailable add-on measurements.
- Tiny but valid measured add-ons now remain eligible for Top Consumers, while partial add-on totals are labelled as partial instead of estimated.

## 4.1.13 (2026-08-28)

- Isolation: Bento CSS is component-local and cannot be captured from `window.HAToolsBentoCSS` by load order.
- Isolation: persistence is now card-local, removing `window._haToolsPersistence` load-order coupling while retaining existing localStorage keys.
- Removed the document-wide sibling-card injector and its global observers/timers; the donate section now stays inside Storage Monitor's own card shadow root.
- Recorder and missing Supervisor disk values no longer use fabricated fallback sizes; unavailable measurements render as N/A and estimates are labelled.
- Fixed the 30-second render throttle and aligned persisted settings with the `ha-storage-monitor-` namespace.

## 4.1.12 (2026-08-21)

- Security: escape Supervisor and Home Assistant runtime values at every card HTML sink, including host/OS metadata, categories, integrations, backups, Top Consumers, and cleanup descriptions.

## 4.1.11 (2026-07-18)

- Fix (UI): the small accent dot before section titles no longer detaches from the title text (it was pushed to the opposite edge by the header's flex space-between); it is now pinned next to the title.

## [4.1.8] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.7] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.6] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.3] - 2026-05-12

### Fixed
- Removed Google Fonts CDN @import (1 occurrence(s)); now uses system font stack with Inter as the preferred locally-installed face.
- Normalized bare `font-family: "Inter", sans-serif` declarations to a complete cross-platform system stack.
- Privacy section in README: claim now matches behaviour (no CDN dependencies).

All notable changes to **Storage Monitor** are documented here.

## [4.0.0] - 2026-05-10

### Major
- **Split from `MacSiem/ha-tools` monorepo** into a dedicated standalone HACS plugin.
- Bundled Bento Design System CSS inline — no shared dependency required.
- Inlined `_haToolsEsc` XSS sanitizer.
- Persistence keys migrated to per-tool namespace `ha-storage-monitor-…` (clean break — old data under `ha-tools-…` is **not** migrated automatically).
- Donation/support footer added to the panel.
- Cross-tool discovery banner removed; each tool stands on its own.

### Compatibility

- Home Assistant ≥ 2024.1.0
