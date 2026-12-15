# SPDX-License-Identifier: GPL-3.0-only
"""
java_ipc.py — PassMan Java IPC Bridge

Manages the Java BookManager subprocess and provides a thread-safe
interface for sending commands and receiving responses.

Protocol: newline-delimited JSON over stdin/stdout.
  Request:  {"cmd": "<command>", "id": <int>, ...args}
  Response: {"id": <int>, "ok": true,  "data": ...}
            {"id": <int>, "ok": false, "error": "<message>"}

All public methods raise IPCError on failure.
"""

import json
import subprocess
import threading
import itertools
import sys
from pathlib import Path


class IPCError(Exception):
    """Raised when the Java process returns ok=false or is unreachable."""
    pass


class JavaIPC:
    """
    Thread-safe IPC client for the Java BookManager process.

    Usage:
        ipc = JavaIPC("BookManager.jar")
        ipc.start()
        books = ipc.send("list_books")          # returns parsed data value
        ipc.send("write_book", name="x.passmanbook", data="<base64>")
        ipc.stop()
    """

    def __init__(self, jar_path: str):
        self._jar_path = jar_path
        self._process: subprocess.Popen | None = None
        self._lock = threading.Lock()
        self._id_counter = itertools.count(1)

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    def start(self):
        """
        Spawn the Java BookManager process.
        Raises FileNotFoundError if the jar is missing.
        Raises RuntimeError if the process fails to start.
        """
        jar = Path(self._jar_path).resolve()
        if not jar.exists():
            raise FileNotFoundError(f"Java BookManager jar not found: {jar}")

        try:
            self._process = subprocess.Popen(
                ["java", "-jar", str(jar)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=sys.stderr,          # Java debug logs go to our stderr
                text=True,
                bufsize=1,                  # line-buffered
                encoding="utf-8",
            )
        except FileNotFoundError:
            raise RuntimeError(
                "Java runtime not found. Please ensure Java 21 is installed."
            )

        # Verify the process started cleanly with a ping
        try:
            self.send("ping")
        except Exception as e:
            self.stop()
            raise RuntimeError(f"Java BookManager did not respond to ping: {e}")

    def stop(self):
        """Terminate the Java process gracefully."""
        process = self._process
        if process is None:
            return
        self._process = None
        with process:
            try:
                process.stdin.close()
                process.wait(timeout=3)
            except (OSError, subprocess.TimeoutExpired):
                process.kill()

    def is_running(self) -> bool:
        return self._process is not None and self._process.poll() is None

    # ── Send / Receive ────────────────────────────────────────────────────────

    def send(self, cmd: str, **kwargs) -> object:
        """
        Send a command to Java and return the parsed `data` value on success.

        Thread-safe: acquires a lock for the full send→receive cycle.

        Raises:
            IPCError   — Java returned ok=false
            RuntimeError — Java process is not running
            ValueError   — Response could not be parsed
        """
        if not self.is_running():
            raise RuntimeError("Java BookManager is not running")

        request_id = next(self._id_counter)
        payload = {"cmd": cmd, "id": request_id, **kwargs}
        line = json.dumps(payload, separators=(",", ":"))

        with self._lock:
            try:
                self._process.stdin.write(line + "\n")
                self._process.stdin.flush()
            except BrokenPipeError:
                raise RuntimeError("Java BookManager process has terminated unexpectedly")

            response_line = self._process.stdout.readline()

        if not response_line:
            raise RuntimeError("Java BookManager closed stdout unexpectedly")

        try:
            response = json.loads(response_line.strip())
        except json.JSONDecodeError as e:
            raise ValueError(f"Malformed JSON from Java: {response_line!r} — {e}")

        # Validate the response id matches (guards against desync)
        resp_id = response.get("id")
        if resp_id != request_id:
            raise ValueError(
                f"IPC id mismatch: sent {request_id}, got {resp_id}"
            )

        if not response.get("ok"):
            raise IPCError(response.get("error", "Unknown error from Java"))

        return response.get("data")

    # ── Convenience wrappers ──────────────────────────────────────────────────

    def set_root(self, path: str) -> None:
        self.send("set_root", path=path)

    def get_root(self) -> str | None:
        return self.send("get_root")

    def list_books(self) -> list[str]:
        result = self.send("list_books")
        return result if isinstance(result, list) else []

    def read_book(self, name: str) -> str:
        """Returns base64-encoded encrypted blob."""
        return self.send("read_book", name=name)

    def write_book(self, name: str, data: str) -> None:
        """Accepts base64-encoded encrypted blob."""
        self.send("write_book", name=name, data=data)

    def delete_book(self, name: str) -> None:
        self.send("delete_book", name=name)

    def nuke(self) -> int:
        """Wipe all books. Returns count of files wiped."""
        return self.send("nuke")

    def get_theme(self) -> str:
        """Returns 'dark' or 'light'."""
        return self.send("get_theme")

    def set_theme(self, theme: str) -> None:
        self.send("set_theme", theme=theme)


# ── Module-level singleton ────────────────────────────────────────────────────

_instance: JavaIPC | None = None


def get() -> JavaIPC:
    """Return the module-level JavaIPC singleton. Must call init() first."""
    if _instance is None:
        raise RuntimeError("JavaIPC has not been initialised. Call java_ipc.init() first.")
    return _instance


def init(jar_path: str) -> JavaIPC:
    """Initialise and start the module-level singleton."""
    global _instance
    _instance = JavaIPC(jar_path)
    _instance.start()
    return _instance


def shutdown():
    """Stop the module-level singleton."""
    global _instance
    if _instance:
        _instance.stop()
        _instance = None
