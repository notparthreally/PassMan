# SPDX-License-Identifier: GPL-3.0-only
"""
credential_book.py — PassMan Credential Book Operations

A credential book is an encrypted JSON vault containing a list of entries.
Each entry has: id, title, username, password, url, notes.

All functions operate on raw encrypted blobs (bytes).
The caller is responsible for reading/writing blobs via Java IPC.

Entry schema:
    {
        "id":       str  (UUID4, assigned on creation),
        "title":    str,
        "username": str,
        "password": str,
        "url":      str  (optional, default ""),
        "notes":    str  (optional, default "")
    }
"""

import uuid
from backend.crypto.core import encrypt, decrypt


# ── Validation ────────────────────────────────────────────────────────────────

REQUIRED_ENTRY_FIELDS = ("title", "username", "password")
MAX_FIELD_LENGTH = 2048


def _validate_entry(entry: dict) -> dict:
    """
    Validate and normalise an entry dict.
    Raises ValueError on missing required fields or oversized values.
    Returns a clean copy with all expected keys present.
    """
    if not isinstance(entry, dict):
        raise ValueError("Entry must be a dict")

    for field in REQUIRED_ENTRY_FIELDS:
        val = entry.get(field, "").strip()
        if not val:
            raise ValueError(f"Entry field '{field}' must not be empty")

    clean = {
        "id":       entry.get("id", ""),          # preserved if updating, empty if new
        "title":    entry["title"].strip(),
        "username": entry["username"].strip(),
        "password": entry["password"],             # don't strip passwords
        "url":      entry.get("url", "").strip(),
        "notes":    entry.get("notes", "").strip(),
    }

    for key, val in clean.items():
        if len(val) > MAX_FIELD_LENGTH:
            raise ValueError(f"Entry field '{key}' exceeds maximum length of {MAX_FIELD_LENGTH}")

    return clean


# ── Book lifecycle ────────────────────────────────────────────────────────────

def create(password: str) -> bytes:
    """
    Create a new empty credential book and return its encrypted blob.
    Raises ValueError if password is empty.
    """
    if not password:
        raise ValueError("Password must not be empty")

    vault = {"type": "credentials", "entries": []}
    return encrypt(vault, password)


def open_book(blob: bytes, password: str) -> dict:
    """
    Decrypt a credential book blob and return its vault dict.
    Raises cryptography.exceptions.InvalidTag on wrong password.
    """
    vault = decrypt(blob, password)
    if vault.get("type") != "credentials":
        raise ValueError("Not a credential book")
    return vault


# ── Entry CRUD ────────────────────────────────────────────────────────────────

def list_entries(blob: bytes, password: str) -> list[dict]:
    """
    Decrypt and return all entries from a credential book.
    Passwords are included — the frontend is responsible for masking them.
    """
    vault = open_book(blob, password)
    return vault.get("entries", [])


def add_entry(blob: bytes, password: str, entry: dict) -> bytes:
    """
    Add a new entry to a credential book.
    Assigns a fresh UUID to the entry.
    Returns the updated encrypted blob.
    """
    vault = open_book(blob, password)
    clean = _validate_entry(entry)
    clean["id"] = str(uuid.uuid4())
    vault["entries"].append(clean)
    return encrypt(vault, password)


def update_entry(blob: bytes, password: str, entry_id: str, updated: dict) -> bytes:
    """
    Update an existing entry by id.
    Raises KeyError if no entry with entry_id is found.
    Returns the updated encrypted blob.
    """
    if not entry_id:
        raise ValueError("entry_id must not be empty")

    vault = open_book(blob, password)
    entries = vault.get("entries", [])

    for i, e in enumerate(entries):
        if e.get("id") == entry_id:
            clean = _validate_entry(updated)
            clean["id"] = entry_id           # preserve original id
            entries[i] = clean
            vault["entries"] = entries
            return encrypt(vault, password)

    raise KeyError(f"No entry found with id: {entry_id}")


def delete_entry(blob: bytes, password: str, entry_id: str) -> bytes:
    """
    Delete an entry by id.
    Raises KeyError if no entry with entry_id is found.
    Returns the updated encrypted blob.
    """
    if not entry_id:
        raise ValueError("entry_id must not be empty")

    vault = open_book(blob, password)
    entries = vault.get("entries", [])
    original_count = len(entries)

    vault["entries"] = [e for e in entries if e.get("id") != entry_id]

    if len(vault["entries"]) == original_count:
        raise KeyError(f"No entry found with id: {entry_id}")

    return encrypt(vault, password)
