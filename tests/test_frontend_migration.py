"""Resource migration leaves foreign resources untouched and fences unload races."""
import asyncio
import importlib
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class MigrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.urls = set()
        frontend = types.ModuleType('homeassistant.components.frontend')
        frontend.DATA_EXTRA_MODULE_URL = 'extra'
        frontend.DATA_PANELS = 'panels'
        frontend.add_extra_js_url = lambda hass, url: self.urls.add(url)
        frontend.remove_extra_js_url = lambda hass, url: self.urls.remove(url)
        frontend.async_remove_panel = lambda *args, **kwargs: None
        components = types.ModuleType('homeassistant.components')
        components.frontend = frontend
        components.panel_custom = types.ModuleType('homeassistant.components.panel_custom')
        http = types.ModuleType('homeassistant.components.http')
        http.StaticPathConfig = object
        ha = types.ModuleType('homeassistant')
        package = types.ModuleType('migration_test')
        package.__path__ = [str(Path(__file__).resolve().parents[1] / 'custom_components/ha_storage_monitor')]
        modules = {'homeassistant': ha, 'homeassistant.components': components,
                   'homeassistant.components.frontend': frontend,
                   'homeassistant.components.panel_custom': components.panel_custom,
                   'homeassistant.components.http': http, 'migration_test': package}
        self.patcher = patch.dict(sys.modules, modules)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.addCleanup(lambda: [sys.modules.pop(k, None) for k in
                                 ('migration_test.frontend', 'migration_test.const')])
        self.m = importlib.import_module('migration_test.frontend')
        self.items = []
        self.resources = types.SimpleNamespace(loaded=True, async_items=lambda: list(self.items))
        self.hass = types.SimpleNamespace(data={'lovelace': {'resources': self.resources}, 'extra': self.urls})
        self.receipt = {'extra_url': None, 'panel': None, 'panel_snapshot': None,
                        'lock': asyncio.Lock(), 'closed': False}

    async def test_guided_migration_is_idempotent_and_preserves_foreign_resource(self):
        old = {'id': 'old', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js?v=4', 'type': 'module'}
        self.items.append(old.copy())
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'migration_required')
        self.assertEqual(self.items, [old])
        self.assertFalse(self.urls)
        self.items.clear()  # Administrator removes it, outside integration code.
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'registered')
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'registered')
        self.assertEqual(len(self.urls), 1)
        await self.m.async_unregister(self.hass, self.receipt)
        self.assertFalse(self.urls)
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'unavailable')

    async def test_yaml_or_missing_resources_never_inject(self):
        for lovelace in ({'mode': 'yaml', 'resources': self.resources}, None):
            self.hass.data['lovelace'] = lovelace
            self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'manual_required')
            self.assertFalse(self.urls)

    async def test_yaml_resources_are_read_but_never_changed(self):
        self.hass.data['lovelace'] = {'mode': 'yaml', 'resources': self.resources}
        own = {'url': '/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.3.0', 'type': 'module'}
        old = {'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'}
        self.items[:] = [own.copy()]
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'existing_resource')
        self.items[:] = [old.copy()]
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'manual_required')
        self.items[:] = [own.copy(), old.copy()]
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'manual_required')
        self.assertEqual(self.items, [own, old])
        self.assertFalse(self.urls)

    async def test_manual_integration_resource_is_not_adopted(self):
        item = {'id': 'manual', 'url': '/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.3.0',
                'type': 'module'}
        self.items.append(item.copy())
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'existing_resource')
        await self.m.async_unregister(self.hass, self.receipt)
        self.assertEqual(self.items, [item])
        self.assertFalse(self.urls)

    async def test_unload_fences_inflight_resource_load(self):
        started, resume = asyncio.Event(), asyncio.Event()
        async def load():
            started.set()
            await resume.wait()
        self.resources.loaded = False
        self.resources.async_load = load
        pending = asyncio.create_task(self.m.async_reconcile_card(self.hass, self.receipt))
        await started.wait()
        cleanup = asyncio.create_task(self.m.async_unregister(self.hass, self.receipt))
        await asyncio.sleep(0)
        resume.set()
        self.assertEqual(await pending, 'unavailable')
        await cleanup
        self.assertFalse(self.urls)

    async def test_foreign_arrives_after_registration_only_owned_extra_removed(self):
        await self.m.async_reconcile_card(self.hass, self.receipt)
        foreign = {'id': 'manual', 'url': '/local/ha-storage-monitor.js', 'type': 'module'}
        self.items.append(foreign)
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'migration_required')
        self.assertEqual(self.items, [foreign])
        self.assertFalse(self.urls)


    # 5.4.4: the repair switches the HACS Dashboard resource in place.
    def _writable(self):
        async def update(item_id, data):
            for item in self.items:
                if item['id'] == item_id:
                    item.update(data)
                    return item
            raise KeyError(item_id)

        async def delete(item_id):
            self.items[:] = [item for item in self.items if item['id'] != item_id]

        self.resources.async_update_item = update
        self.resources.async_delete_item = delete

    async def test_repair_switches_the_hacs_resource_in_place_without_a_gap(self):
        self._writable()
        for path in ('/hacsfiles/ha-storage-monitor/ha-storage-monitor.js?hacstag=1',
                     '/local/community/ha-storage-monitor/ha-storage-monitor.js?v=1183060154-v5.4.3'):
            self.items[:] = [{'id': 'hacs', 'url': path, 'type': 'module'},
                             {'id': 'other', 'url': '/hacsfiles/other-card/other-card.js', 'type': 'module'}]
            self.assertEqual(self.m.legacy_resource_urls(self.hass), [path])
            self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'migration_required')
            self.assertEqual(self.items[0]['url'], path, 'Nothing changes before the administrator submits')
            self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'switched')
            self.assertEqual(self.items, [{'id': 'hacs', 'url': self.m.CARD_URL, 'type': 'module'},
                                          {'id': 'other', 'url': '/hacsfiles/other-card/other-card.js', 'type': 'module'}])
            self.assertFalse(self.urls, 'The switched resource serves the card; no second module is added')
            self.assertEqual(self.m.legacy_resource_urls(self.hass), [])
            self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'existing_resource')

    async def test_repair_removes_a_duplicate_next_to_the_integration_resource(self):
        self._writable()
        self.items[:] = [{'id': 'own', 'url': self.m.CARD_URL, 'type': 'module'},
                         {'id': 'hacs', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'}]
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'migration_required')
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'switched')
        self.assertEqual([item['id'] for item in self.items], ['own'])

    async def test_repair_leaves_other_paths_and_yaml_and_reports_them(self):
        self._writable()
        manual = {'id': 'manual', 'url': '/local/ha-storage-monitor.js', 'type': 'module'}
        renamed = {'id': 'renamed', 'url': '/hacsfiles/storage/ha-storage-monitor.js', 'type': 'module'}
        self.items[:] = [manual.copy(), renamed.copy()]
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'migration_required')
        self.assertEqual(self.items, [manual, renamed])
        self.assertEqual(self.m.legacy_resource_urls(self.hass), [manual['url'], renamed['url']])
        # A HACS copy is switched while a manual copy elsewhere still blocks the repair.
        self.items.append({'id': 'hacs', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'})
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'migration_required')
        self.assertEqual(self.items[:2], [manual, renamed])
        self.assertEqual(self.items[2]['url'], self.m.CARD_URL)
        self.hass.data['lovelace'] = {'mode': 'yaml', 'resources': self.resources}
        self.items[:] = [{'id': 'hacs', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'}]
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'manual_required')
        self.assertEqual(self.items[0]['url'], '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js')
        self.hass.data['lovelace'] = None
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'manual_required')

    async def test_repair_after_unload_changes_nothing(self):
        self._writable()
        self.items[:] = [{'id': 'hacs', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'}]
        await self.m.async_unregister(self.hass, self.receipt)
        self.assertEqual(await self.m.async_switch_legacy_resource(self.hass, self.receipt), 'unavailable')
        self.assertEqual(self.items[0]['url'], '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js')

    async def test_start_up_updates_only_the_version_of_the_integration_resource(self):
        self._writable()
        old = {'id': 'own', 'url': '/ha-storage-monitor-assets/ha-storage-monitor.js?v=5.4.3', 'type': 'module'}
        other = {'id': 'other', 'url': '/hacsfiles/other-card/other-card.js?v=1', 'type': 'module'}
        self.items[:] = [old.copy(), other.copy()]
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'existing_resource')
        self.assertEqual(self.items, [{**old, 'url': self.m.CARD_URL}, other])
        # YAML resources are never rewritten.
        self.items[:] = [old.copy()]
        self.hass.data['lovelace'] = {'mode': 'yaml', 'resources': self.resources}
        self.assertEqual(await self.m.async_reconcile_card(self.hass, self.receipt), 'existing_resource')
        self.assertEqual(self.items, [old])

    async def test_removing_the_integration_removes_only_its_resources(self):
        self._writable()
        hacs = {'id': 'hacs', 'url': '/hacsfiles/ha-storage-monitor/ha-storage-monitor.js', 'type': 'module'}
        other = {'id': 'other', 'url': '/hacsfiles/other-card/other-card.js', 'type': 'module'}
        self.items[:] = [{'id': 'own', 'url': self.m.CARD_URL, 'type': 'module'}, hacs.copy(), other.copy()]
        await self.m.async_remove_card_resources(self.hass)
        self.assertEqual(self.items, [hacs, other])
        self.items[:] = [{'id': 'own', 'url': self.m.CARD_URL, 'type': 'module'}]
        self.hass.data['lovelace'] = {'mode': 'yaml', 'resources': self.resources}
        await self.m.async_remove_card_resources(self.hass)
        self.assertEqual(len(self.items), 1)


if __name__ == '__main__':
    unittest.main()
