"""Admin read gates and source confirmation are independent of HA internals."""
import asyncio
import importlib
from types import SimpleNamespace as Obj
import unittest

from test_storage_runtime import PKG


class BindingTests(unittest.TestCase):
    def setUp(self):
        self.m = importlib.import_module(f"{PKG}.bindings")
        self.a = dict(mountpoint="/config", root="/config", major_minor="8:1",
                      fstype="ext4", device="/dev/disk", mount_id="4", total_bytes=1000)

    def test_only_enumerated_selection_and_nonempty_sources(self):
        for selection in ([], ["/private"], ["/config", "/config"]):
            with self.assertRaises(ValueError):
                self.m.confirm_bindings([self.a], selection, [])

    def test_retain_binding_uuid_when_only_runtime_mount_id_changes(self):
        first = self.m.confirm_bindings([self.a], ["/config"], [])
        after = self.m.confirm_bindings([dict(self.a, mount_id="5")], ["/config"], first)
        self.assertEqual(first[0]["source_uuid"], after[0]["source_uuid"])
        self.assertEqual(first[0]["binding_revision"], after[0]["binding_revision"])

    def test_changed_filesystem_requires_new_explicit_binding(self):
        first = self.m.confirm_bindings([self.a], ["/config"], [])
        after = self.m.confirm_bindings([dict(self.a, device="/dev/new")], ["/config"], first)
        self.assertNotEqual(first[0]["source_uuid"], after[0]["source_uuid"])

    def test_a_saved_disk_that_is_unplugged_keeps_its_binding_and_history(self):
        usb = dict(self.a, mountpoint="/media/usb", root="/", device="/dev/sdb1", major_minor="8:17")
        saved = self.m.confirm_bindings([self.a, usb], ["/config", "/media/usb"], [])
        after = self.m.confirm_bindings([self.a], ["/config", "/media/usb"], saved)
        self.assertEqual(after, saved)
        self.assertEqual(self.m.confirm_bindings([self.a], ["/config"], saved), saved[:1], "unselecting removes it")

    def test_a_disk_selected_again_gets_its_id_back(self):
        usb = dict(self.a, mountpoint="/media/usb", root="/", device="/dev/sdb1", major_minor="8:17", total_bytes=500)
        saved = self.m.confirm_bindings([self.a, usb], ["/config", "/media/usb"], [])
        without = self.m.confirm_bindings([self.a, usb], ["/config"], saved)
        remembered = self.m.unselected_bindings(without, saved, [])
        self.assertEqual([item["mountpoint"] for item in remembered], ["/media/usb"])
        # Also under another number, but not another stick in the same place.
        for item, same in ((usb, True), (dict(usb, major_minor="8:33", device="/dev/sdc1"), True),
                           (dict(usb, total_bytes=501), False), (dict(usb, fstype="exfat"), False),
                           (dict(usb, major_minor="8:33", total_bytes=501), False)):
            again = self.m.confirm_bindings([self.a, item], ["/config", "/media/usb"], without, remembered)
            self.assertEqual(again[1]["source_uuid"] == saved[1]["source_uuid"], same, item)
            left = self.m.unselected_bindings(again, without, remembered)
            self.assertEqual([item["source_uuid"] for item in left], [] if same else [saved[1]["source_uuid"]])

    def test_a_duplicate_made_by_an_earlier_version_keeps_its_present_id(self):
        first = self.m.confirm_bindings([self.a], ["/config"], [])[0]
        second = dict(first, source_uuid="duplicate")
        after = self.m.confirm_bindings([self.a], ["/config"], [second], [first])
        self.assertEqual(after[0]["source_uuid"], "duplicate")

    def test_a_new_device_number_keeps_the_id_and_another_disk_does_not_get_it(self):
        usb = dict(self.a, mountpoint="/media/usb", root="/", device="/dev/sdb1", major_minor="8:17", filesystem_id="aa")
        nas = dict(self.a, mountpoint="/media/nas", root="/", device="nas:/share", major_minor="0:50", fstype="nfs4")
        exfat = dict(usb, fstype="exfat", filesystem_id=None)
        for item, change, same in (
                (usb, {"major_minor": "8:33", "device": "/dev/sdc1"}, True), (nas, {"major_minor": "0:61"}, True),
                (usb, {"major_minor": "8:33", "total_bytes": 1001}, True), (usb, {"filesystem_id": "bb"}, False),
                (nas, {"major_minor": "0:61", "total_bytes": 1001}, True),
                (exfat, {"major_minor": "8:33", "total_bytes": 1001}, False), (exfat, {"major_minor": "8:33"}, True),
                (usb, {"major_minor": "8:34", "device": "/dev/sdc2"}, False),
                (usb, {"major_minor": "8:33", "filesystem_id": "bb"}, False),
                (nas, {"major_minor": "0:61", "device": "nas:/other"}, False)):
            with self.subTest(change=change):
                saved = self.m.confirm_bindings([item], [item["mountpoint"]], [])
                after = self.m.confirm_bindings([dict(item, **change)], [item["mountpoint"]], saved)
                self.assertEqual(after[0]["source_uuid"] == saved[0]["source_uuid"], same)

    def test_the_number_of_remembered_disks_is_limited_and_the_useless_ones_go_first(self):
        limit = self.m.MAX_UNSELECTED
        old = [dict(source_uuid=str(i)) for i in range(limit + 2)]
        def kept(in_use):
            return [item["source_uuid"] for item in self.m.unselected_bindings([], [], old, in_use)]
        self.assertGreaterEqual(limit, 100)
        self.assertEqual(kept(None), [str(i) for i in range(2, limit + 2)], "nothing is known: the oldest go")
        in_use = {str(i) for i in range(limit + 2)} - {"5", str(limit)}
        self.assertEqual(set(kept(in_use)), in_use)
        self.assertEqual(kept(in_use - {"7"})[:3], ["0", "1", "2"])

    def test_inventory_ambiguity_is_rejected(self):
        with self.assertRaises(ValueError):
            self.m.confirm_bindings([self.a, self.a], ["/config"], [])


class AccessTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.m = importlib.import_module(f"{PKG}.access")
        self.user = Obj(id="admin", is_admin=True, is_active=True)
        self.connection = Obj(user=self.user, closed=False)
        self.lookup = self.user
        async def get_user(user_id):
            return self.lookup
        self.hass = Obj(auth=Obj(async_get_user=get_user))

    async def allowed(self):
        return await self.m.async_current_admin(self.hass, self.connection, "admin")

    async def test_active_admin_requires_fresh_auth_user(self):
        self.assertTrue(await self.allowed())
        for lookup in (None, Obj(id="admin", is_admin=False, is_active=True),
                       Obj(id="admin", is_admin=True, is_active=False),
                       Obj(id="other", is_admin=True, is_active=True)):
            self.lookup = lookup
            self.assertFalse(await self.allowed())

    async def test_replaced_or_closed_connection_denied(self):
        self.connection.user = Obj(id="other", is_admin=True, is_active=True)
        self.assertFalse(await self.allowed())
        self.connection.user = self.user
        self.connection.closed = True
        self.assertFalse(await self.allowed())

    async def test_role_loss_during_auth_await_denied(self):
        entered, release = asyncio.Event(), asyncio.Event()
        async def get_user(user_id):
            entered.set()
            await release.wait()
            return Obj(id="admin", is_admin=True, is_active=True)
        self.hass.auth.async_get_user = get_user
        task = asyncio.create_task(self.allowed())
        await entered.wait()
        self.connection.user.is_admin = False
        release.set()
        self.assertFalse(await task)

    async def test_auth_failure_is_denial(self):
        async def get_user(user_id):
            raise OSError("private failure")
        self.hass.auth.async_get_user = get_user
        self.assertFalse(await self.allowed())


if __name__ == "__main__":
    unittest.main()
