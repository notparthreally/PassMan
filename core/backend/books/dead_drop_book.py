# SPDX-License-Identifier: GPL-3.0-only
"""
dead_drop_book.py — PassMan Dead Drop Operations

A dead drop is a single encrypted message vault.
Once opened, the message is revealed. That's it — no editing.

Dead drops are write-once by design: create it once with a message and
password, share the file + password out-of-band, the recipient opens it.
"""

from backend.crypto.core import encrypt, decrypt


def create(message: str, password: str) -> bytes:
    """
    Create a new dead drop and return its encrypted blob.
    Raises ValueError if message or password is empty.
    """
    if not message or not message.strip():
        raise ValueError("Dead drop message must not be empty")
    if not password:
        raise ValueError("Password must not be empty")

    vault = {"type": "dead_drop", "message": message}
    return encrypt(vault, password)


def read_message(blob: bytes, password: str) -> str:
    """
    Decrypt a dead drop blob and return the plaintext message.
    Raises cryptography.exceptions.InvalidTag on wrong password.
    Raises ValueError if the blob is not a dead drop.
    """
    vault = decrypt(blob, password)
    if vault.get("type") != "dead_drop":
        raise ValueError("Not a dead drop")
    return vault["message"]
