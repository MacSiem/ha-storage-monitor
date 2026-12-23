# How the screenshots were made

All images show the 5.4.7 card from this repository (`ha-storage-monitor.js`),
rendered in Chrome by `marketing/harness.html` on 23 December 2026. The harness
stands in for Home Assistant: the disk, add-ons, backups and the measured
history are example data, not a real household. The images show how the card
looks; they are not test evidence.

- `card-main-*-5.4.7.png`: Overview with Supervisor data, 480 px wide, after the
  add-on sizes were measured (they are read when the add-on list is opened).
- `card-history-*-5.4.7.png`: Measured history with the Integration, 480 px wide.
- `marketing/0*.png` and the images above are taken with `marketing/shots.json`;
  the `showcase-*` files and `banner.png` are composed from them.
  The banner uses the overview from the gauge down.

Long views are cut at the bottom. Harness parameters: `theme`, `mode`
(`native` for the Integration) and `width`.
