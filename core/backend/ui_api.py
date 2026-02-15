import os
from backend.config import load, save
from backend.fs.book_store import save as fs_save
from backend.books import credential_book, dead_drop_book
from backend.crypto.wipe import secure_wipe


class UIAPI:
    def _touch_root_marker(self, path):
        with open(os.path.join(path, ".passman_root"), "w", encoding="utf-8") as fh:
            fh.write("ok")

    def _remember_recent(self, name):
        cfg = load()
        recent = [item for item in cfg["recent_books"] if item != name]
        cfg["recent_books"] = [name] + recent
        cfg["recent_books"] = cfg["recent_books"][:10]
        save(cfg)

    def get_app_state(self):
        cfg = load()
        root = cfg["books_dir"]

        return {
            "books_dir": root,
            "setup_complete": cfg["setup_complete"],
            "recent_books": cfg["recent_books"],
            "book_count": len(self.list_books()) if root and os.path.isdir(root) else 0
        }

    def complete_first_time_setup(self, path):
        cfg = load()
        cfg["books_dir"] = path
        cfg["setup_complete"] = True
        save(cfg)

        os.makedirs(path, exist_ok=True)
        self._touch_root_marker(path)
        return True

    def set_books_dir(self, path):
        cfg = load()
        cfg["books_dir"] = path
        save(cfg)
        os.makedirs(path, exist_ok=True)
        self._touch_root_marker(path)
        return True

    def list_books(self):
        cfg = load()
        root = cfg["books_dir"]
        if not root or not os.path.isdir(root):
            return []

        return sorted([
            f for f in os.listdir(root)
            if os.path.isfile(os.path.join(root, f)) and not f.startswith(".")
        ])

    def create_credential_book(self, name, password):
        root = load()["books_dir"]
        fs_save(root, name, credential_book.create(password))
        self._remember_recent(name)
        return True

    def create_dead_drop(self, name, message, password):
        root = load()["books_dir"]
        fs_save(root, name, dead_drop_book.create(message, password))
        self._remember_recent(name)
        return True

    def nuke(self):
        root = load()["books_dir"]
        for f in os.listdir(root):
            secure_wipe(os.path.join(root, f))
        return True
