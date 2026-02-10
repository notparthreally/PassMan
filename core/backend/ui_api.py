import os
from backend.config import load, save
from backend.fs.book_store import save as fs_save
from backend.books import credential_book, dead_drop_book
from backend.crypto.wipe import secure_wipe

class UIAPI:
    def set_books_dir(self, path):
        cfg = load()
        cfg["books_dir"] = path
        save(cfg)
        open(os.path.join(path, ".passman_root"), "w").write("ok")
        return True

    def create_credential_book(self, name, password):
        root = load()["books_dir"]
        fs_save(root, name, credential_book.create(password))
        return True

    def create_dead_drop(self, name, message, password):
        root = load()["books_dir"]
        fs_save(root, name, dead_drop_book.create(message, password))
        return True

    def nuke(self):
        root = load()["books_dir"]
        for f in os.listdir(root):
            secure_wipe(os.path.join(root, f))
        return True
