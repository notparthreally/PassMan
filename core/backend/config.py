import json, os

CONFIG_PATH = os.path.join(os.getcwd(), "passman_config.json")

def load():
    if not os.path.exists(CONFIG_PATH):
        return {"books_dir": None}
    return json.load(open(CONFIG_PATH))

def save(cfg):
    json.dump(cfg, open(CONFIG_PATH, "w"))
