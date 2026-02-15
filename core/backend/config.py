import json
import os

CONFIG_PATH = os.path.join(os.getcwd(), "passman_config.json")
DEFAULT_CONFIG = {
    "books_dir": None,
    "setup_complete": False,
    "recent_books": []
}


def _sanitize(cfg):
    merged = DEFAULT_CONFIG.copy()
    merged.update(cfg or {})

    recent = merged.get("recent_books")
    if not isinstance(recent, list):
        merged["recent_books"] = []
    else:
        merged["recent_books"] = [str(x) for x in recent][:10]

    return merged


def load():
    if not os.path.exists(CONFIG_PATH):
        return DEFAULT_CONFIG.copy()

    with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
        return _sanitize(json.load(fh))


def save(cfg):
    with open(CONFIG_PATH, "w", encoding="utf-8") as fh:
        json.dump(_sanitize(cfg), fh, indent=2)
