# SPDX-License-Identifier: GPL-3.0-only
"""Exercise the desktop backend with disposable data and a separate Java config."""

import os
from pathlib import Path
import secrets
import shutil
import sys
import tempfile
import unittest

from cryptography.exceptions import InvalidTag

CORE = Path(__file__).resolve().parents[1] / "core"
sys.path.insert(0, str(CORE))

from backend import java_ipc
from backend.books import credential_book, dead_drop_book
from backend.ui_api import UIAPI


class BookTests(unittest.TestCase):
    def setUp(self):
        self.password = secrets.token_urlsafe(24)

    def test_distinct_ciphertext_for_identical_books(self):
        first = credential_book.create(self.password)
        second = credential_book.create(self.password)
        self.assertNotEqual(first, second)
        self.assertEqual(credential_book.list_entries(first, self.password), [])

    def test_wrong_password_and_modified_data_are_rejected(self):
        blob = credential_book.create(self.password)
        with self.assertRaises(InvalidTag):
            credential_book.open_book(blob, self.password + "x")
        changed = blob[:-1] + bytes([blob[-1] ^ 1])
        with self.assertRaises(InvalidTag):
            credential_book.open_book(changed, self.password)

    def test_dead_drop_round_trip_and_type_check(self):
        message = "नमस्कार\nExample message"
        blob = dead_drop_book.create(message, self.password)
        self.assertEqual(dead_drop_book.read_message(blob, self.password), message)
        with self.assertRaises(ValueError):
            credential_book.open_book(blob, self.password)

    def test_blank_message_is_rejected(self):
        with self.assertRaises(ValueError):
            dead_drop_book.create("   ", self.password)


class DesktopBackendTests(unittest.TestCase):
    def setUp(self):
        jar = CORE / "BookManager.jar"
        if not jar.is_file():
            self.fail("Build the Java helper first with python scripts/build_java.py")
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        # Java saves config beside its jar. Never load the developer's settings.
        self.jar = shutil.copyfile(jar, root / jar.name)
        self.folder = root / "new books" / "नोंदी"
        self.folder.mkdir(parents=True)
        self.addCleanup(java_ipc.shutdown)
        self.ipc = java_ipc.init(str(self.jar))
        self.api = UIAPI()
        self.assertIsNone(self.ipc.get_root())
        self.ipc.set_root(str(self.folder))

    def data(self, result):
        self.assertTrue(result["ok"], result.get("error"))
        return result["data"]

    def test_settings_survive_restart(self):
        self.ipc.set_theme("light")
        java_ipc.shutdown()
        self.ipc = java_ipc.init(str(self.jar))
        self.assertEqual(Path(self.ipc.get_root()), self.folder)
        self.assertEqual(self.ipc.get_theme(), "light")

    def test_windows_path_escapes(self):
        # POSIX treats a backslash as a literal character in a filename.
        folder = self.folder / (r"notes\test" if os.name == "nt" else r"C:\notes\test")
        folder.mkdir(parents=True)
        self.ipc.set_root(str(folder))
        self.assertEqual(Path(self.ipc.get_root()), folder)

    def test_credentials_on_disk(self):
        name = "demo.passmanbook"
        password = secrets.token_urlsafe(24)
        entry = dict(title="Example", username="reader", password=secrets.token_urlsafe(18))
        self.data(self.api.create_credential_book(name, password))
        entries = self.data(self.api.add_entry(name, password, entry))
        self.assertEqual(self.ipc.list_books(), [name])
        self.assertNotIn(entry["password"].encode(), (self.folder / name).read_bytes())
        entry_id = entries[0]["id"]
        entry["title"] = "Revised title"
        self.data(self.api.update_entry(name, password, entry_id, entry))
        saved = self.data(self.api.open_credential_book(name, password))
        self.assertEqual(saved["entries"][0]["title"], "Revised title")
        self.assertEqual(self.data(self.api.delete_entry(name, password, entry_id)), [])

    def test_dead_drop_is_readable_after_reopen(self):
        name = "note.passmandeaddrop"
        password = secrets.token_urlsafe(24)
        self.data(self.api.create_dead_drop(name, "Example", password))
        self.assertFalse(self.api.open_dead_drop(name, password + "x")["ok"])
        for _ in range(2):
            result = self.data(self.api.open_dead_drop(name, password))
            self.assertEqual(result["message"], "Example")
        self.assertEqual(self.ipc.list_books(), [name])


if __name__ == "__main__":
    unittest.main()
