# SPDX-License-Identifier: GPL-3.0-only
"""
ui_api.py — PassMan Frontend API

Exposed to the JavaScript frontend via pywebview's js_api bridge.
Every public method returns a dict:
    {"ok": True,  "data": ...}   on success
    {"ok": False, "error": "..."}  on failure

Python's responsibilities:
    - Input validation before crypto operations
    - Argon2+AES-GCM encryption / decryption  (via core.py)
    - Encoding/decoding blobs as base64 for Java IPC
    - Orchestrating credential and dead drop book operations

Java's responsibilities (via java_ipc):
    - All file I/O
    - Config persistence
    - Secure wipe
    - Path traversal prevention

Java never sees plaintext. Python never touches the filesystem directly.
"""

import base64
import traceback

from backend import java_ipc
from backend.java_ipc import IPCError
from backend.books import credential_book, dead_drop_book
from cryptography.exceptions import InvalidTag


# ── Helpers ───────────────────────────────────────────────────────────────────

def _ok(data=None) -> dict:
    return {"ok": True, "data": data}


def _err(message: str) -> dict:
    return {"ok": False, "error": message}


def _blob_to_b64(blob: bytes) -> str:
    return base64.b64encode(blob).decode("utf-8")


def _b64_to_blob(b64: str) -> bytes:
    try:
        return base64.b64decode(b64)
    except Exception:
        raise ValueError("Corrupted book data: invalid base64")


def _require(value, name: str) -> str:
    """Validate a required string argument from the frontend."""
    if value is None or str(value).strip() == "":
        raise ValueError(f"'{name}' must not be empty")
    return str(value).strip()


def _safe(fn):
    """
    Decorator: wrap a UIAPI method so that any unhandled exception
    returns a clean {"ok": False, "error": "..."} rather than crashing
    the pywebview bridge.
    """
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except (ValueError, KeyError) as e:
            return _err(str(e))
        except IPCError as e:
            return _err(f"Vault manager error: {e}")
        except InvalidTag:
            return _err("Wrong password — could not decrypt")
        except FileNotFoundError as e:
            return _err(f"Book not found: {e}")
        except RuntimeError as e:
            return _err(f"System error: {e}")
        except Exception:
            traceback.print_exc()
            return _err("An unexpected error occurred")
    wrapper.__name__ = fn.__name__
    return wrapper


# ── API Class ─────────────────────────────────────────────────────────────────

class UIAPI:
    """
    All methods in this class are callable from JavaScript as:
        pywebview.api.<method_name>(args...)

    pywebview serialises return values to JSON automatically.
    """

    # ── Configuration ─────────────────────────────────────────────────────────

    @_safe
    def browse_directory(self) -> dict:
        """
        Open a native folder-picker dialog and return the selected path.
        Returns None in data if the user cancels.
        Uses pywebview's built-in file dialog (avoids tkinter event loop conflicts).
        """
        import webview
        result = self._window.create_file_dialog(
            webview.FileDialog.FOLDER,
            directory="",
            allow_multiple=False,
        )
        if result and len(result) > 0:
            return _ok(result[0])
        return _ok(None)

    @_safe
    def set_books_dir(self, path: str) -> dict:
        """
        Set and persist the books root directory.
        Java validates the path, creates the .passman_root marker, and
        saves it to passman_config.json.
        """
        path = _require(path, "path")
        java_ipc.get().set_root(path)
        return _ok()

    @_safe
    def get_books_dir(self) -> dict:
        """Return the currently configured books directory, or None."""
        result = java_ipc.get().get_root()
        return _ok(result)

    # ── Book listing ──────────────────────────────────────────────────────────

    @_safe
    def list_books(self) -> dict:
        """
        Return the list of recognised book filenames in the books directory.
        The frontend uses this to populate the sidebar.
        """
        books = java_ipc.get().list_books()
        return _ok(books)

    # ── Credential books ──────────────────────────────────────────────────────

    @_safe
    def create_credential_book(self, name: str, password: str) -> dict:
        """
        Create a new empty credential book.
        The frontend supplies the extension. Sanitise the name before writing.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")

        filename = _normalise_name(name)
        blob = credential_book.create(password)
        java_ipc.get().write_book(filename, _blob_to_b64(blob))
        return _ok(filename)

    @_safe
    def open_credential_book(self, name: str, password: str) -> dict:
        """
        Decrypt a credential book and return its entries to the frontend.
        The frontend holds the decrypted list; passwords are included.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")

        b64  = java_ipc.get().read_book(name)
        blob = _b64_to_blob(b64)
        entries = credential_book.list_entries(blob, password)
        return _ok({"name": name, "entries": entries})

    @_safe
    def add_entry(self, name: str, password: str, entry: dict) -> dict:
        """
        Add a new credential entry to a book.
        Re-reads, decrypts, appends, re-encrypts, and writes back.
        Returns the full updated entry list.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")

        if not isinstance(entry, dict):
            return _err("entry must be an object")

        ipc  = java_ipc.get()
        blob = _b64_to_blob(ipc.read_book(name))
        blob = credential_book.add_entry(blob, password, entry)
        ipc.write_book(name, _blob_to_b64(blob))

        entries = credential_book.list_entries(blob, password)
        return _ok(entries)

    @_safe
    def update_entry(self, name: str, password: str, entry_id: str, entry: dict) -> dict:
        """
        Update an existing entry by id.
        Returns the full updated entry list.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")
        entry_id = _require(entry_id, "entry_id")

        if not isinstance(entry, dict):
            return _err("entry must be an object")

        ipc  = java_ipc.get()
        blob = _b64_to_blob(ipc.read_book(name))
        blob = credential_book.update_entry(blob, password, entry_id, entry)
        ipc.write_book(name, _blob_to_b64(blob))

        entries = credential_book.list_entries(blob, password)
        return _ok(entries)

    @_safe
    def delete_entry(self, name: str, password: str, entry_id: str) -> dict:
        """
        Delete a credential entry by id.
        Returns the full updated entry list.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")
        entry_id = _require(entry_id, "entry_id")

        ipc  = java_ipc.get()
        blob = _b64_to_blob(ipc.read_book(name))
        blob = credential_book.delete_entry(blob, password, entry_id)
        ipc.write_book(name, _blob_to_b64(blob))

        entries = credential_book.list_entries(blob, password)
        return _ok(entries)

    # ── Dead drops ────────────────────────────────────────────────────────────

    @_safe
    def create_dead_drop(self, name: str, message: str, password: str) -> dict:
        """
        Create a new dead drop with a single encrypted message.
        """
        name     = _require(name,     "name")
        message  = _require(message,  "message")
        password = _require(password, "password")

        filename = _normalise_name(name)
        blob = dead_drop_book.create(message, password)
        java_ipc.get().write_book(filename, _blob_to_b64(blob))
        return _ok(filename)

    @_safe
    def open_dead_drop(self, name: str, password: str) -> dict:
        """
        Decrypt and return the message from a dead drop.
        """
        name     = _require(name,     "name")
        password = _require(password, "password")

        b64  = java_ipc.get().read_book(name)
        blob = _b64_to_blob(b64)
        message = dead_drop_book.read_message(blob, password)
        return _ok({"name": name, "message": message})

    # ── Deletion ──────────────────────────────────────────────────────────────

    @_safe
    def delete_book(self, name: str) -> dict:
        """
        Securely wipe and delete a single book file.
        Java performs the three-pass overwrite.
        """
        name = _require(name, "name")
        java_ipc.get().delete_book(name)
        return _ok()

    @_safe
    def nuke(self) -> dict:
        """
        Securely wipe ALL books in the books directory.
        Java performs three-pass overwrite on recognised book files and the marker.
        Returns the count of files wiped.
        """
        count = java_ipc.get().nuke()
        return _ok({"wiped": count})

    # ── Settings ──────────────────────────────────────────────────────────

    @_safe
    def get_theme(self) -> dict:
        """Return the current theme ('dark' or 'light')."""
        theme = java_ipc.get().get_theme()
        return _ok(theme)

    @_safe
    def set_theme(self, theme: str) -> dict:
        """Set and persist the theme."""
        theme = _require(theme, "theme")
        java_ipc.get().set_theme(theme)
        return _ok()


# ── Utilities ─────────────────────────────────────────────────────────────────

def _normalise_name(name: str) -> str:
    """
    Sanitise a book name.
    Strips whitespace, removes path separators.
    Accepts .passmanbook, .passmandeaddrop, or any user-chosen name (stealth dead drops).
    """
    name = name.strip()
    # Remove any path components — Java also validates, but defence in depth
    name = name.replace("/", "").replace("\\", "").replace("..", "")
    if not name:
        raise ValueError("Book name is invalid after sanitisation")
    if len(name) > 128:
        raise ValueError("Book name too long (max 128 characters)")
    return name
