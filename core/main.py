import os
import tempfile
import shutil
import webview
from backend.ui_api import UIAPI
from importlib import resources

def extract_frontend():
    temp_root = os.path.join(tempfile.gettempdir(), "passman_frontend")

    if os.path.exists(temp_root):
        shutil.rmtree(temp_root)

    os.makedirs(temp_root, exist_ok=True)

    # Python 3.12–safe resource extraction
    frontend_pkg = resources.files("frontend")

    for item in frontend_pkg.iterdir():
        if item.is_file():
            with item.open("rb") as src:
                with open(os.path.join(temp_root, item.name), "wb") as dst:
                    dst.write(src.read())

    index_path = os.path.join(temp_root, "index.html")

    if not os.path.exists(index_path):
        raise RuntimeError("index.html was not extracted")

    return index_path

def main():
    index_file = extract_frontend()

    file_url = "file:///" + index_file.replace("\\", "/")

    webview.create_window(
        "PassMan",
        file_url,
        js_api=UIAPI(),
        width=1000,
        height=650
    )

    webview.start(http_server=False, debug=True)

if __name__ == "__main__":
    main()
