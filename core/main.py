# SPDX-License-Identifier: GPL-3.0-only
"""Start the Java storage process and display the PassMan desktop UI."""

from importlib import resources
import os
from pathlib import Path
import sys
import time

import webview

from backend import java_ipc
from backend.ui_api import UIAPI


def start_java() -> None:
    # Resolve the jar beside this entry point, independent of the working directory.
    archive = getattr(__loader__, "archive", None)
    jar = Path(archive or __file__).resolve().with_name("BookManager.jar")
    if not jar.is_file():
        raise RuntimeError(
            "Missing BookManager.jar. Run python scripts/build_java.py from the project root."
        )
    java_ipc.init(str(jar))


def _set_windows_icon(ico_path: str) -> None:
    """
    Set the application icon on Windows using ctypes.
    This changes both the taskbar icon and the window title bar icon.
    pywebview's icon= parameter only works on GTK/QT, not Windows.
    """
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        user32.LoadImageW.restype = wintypes.HANDLE
        user32.SendMessageW.argtypes = [
            wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM
        ]
        user32.GetWindowThreadProcessId.argtypes = [
            wintypes.HWND, ctypes.POINTER(wintypes.DWORD)
        ]
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("passman.app")
        # Load icon from .ico file
        icon_flags = 0x00000010  # LR_LOADFROMFILE
        hicon_big = ctypes.windll.user32.LoadImageW(
            0, ico_path, 1, 48, 48, icon_flags  # IMAGE_ICON
        )
        hicon_small = ctypes.windll.user32.LoadImageW(
            0, ico_path, 1, 16, 16, icon_flags
        )
        if not hicon_big:
            print(f"[PassMan] WARNING: Could not load icon from {ico_path}")
            return

        # Apply to all top-level windows owned by this process
        def enum_callback(hwnd, _):
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value != os.getpid():
                return True
            WM_SETICON = 0x0080
            ctypes.windll.user32.SendMessageW(hwnd, WM_SETICON, 1, hicon_big)   # ICON_BIG
            ctypes.windll.user32.SendMessageW(hwnd, WM_SETICON, 0, hicon_small)  # ICON_SMALL
            return True

        WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        ctypes.windll.user32.EnumWindows(WNDENUMPROC(enum_callback), 0)
    except Exception as e:
        print(f"[PassMan] Icon set failed (non-fatal): {e}")


def show_windows(root: Path) -> None:
    ico_path = str(root / "assets" / "passman.ico")
    api = UIAPI()
    splash = webview.create_window(
        "PassMan",
        (root / "splash.html").as_uri(),
        width=520,
        height=380,
        frameless=True,
    )

    def start_app():
        # Set custom icon on Windows (must be done after webview.start creates the window)
        if ico_path and sys.platform == "win32":
            _set_windows_icon(ico_path)

        # Centre the splash on screen
        try:
            screens = webview.screens
            if screens:
                sw, sh = screens[0].width, screens[0].height
                splash.move((sw - 520) // 2, (sh - 380) // 2)
        except Exception:
            pass  # non-fatal

        time.sleep(1.6)

        # Create the main window BEFORE destroying splash —
        # if splash is destroyed first, pywebview sees 0 windows and exits.
        main_win = webview.create_window(
            "PassMan",
            (root / "index.html").as_uri(),
            js_api=api,
            width=1000,
            height=650,
            min_size=(800, 520),
        )
        api._window = main_win   # give browse_directory() access to the window
        splash.destroy()         # now safe — main_win already exists

        # Set icon again for the new main window
        if ico_path and sys.platform == "win32":
            time.sleep(0.3)      # brief delay for window to initialise
            _set_windows_icon(ico_path)

    # Match the Linux renderer installed by requirements.txt.
    if sys.platform.startswith("linux"):
        os.environ.setdefault("PYWEBVIEW_GUI", "qt")
    webview.start(start_app, http_server=False)


def main() -> None:
    try:
        start_java()
    except (RuntimeError, OSError) as exc:
        raise SystemExit(f"Could not start PassMan: {exc}") from exc

    try:
        # A source checkout can use the frontend directly. Python 3.12 also
        # handles zipped resource directories for the lifetime of this context.
        with resources.as_file(resources.files("frontend")) as root:
            show_windows(root.resolve())
    finally:
        java_ipc.shutdown()


if __name__ == "__main__":
    main()
