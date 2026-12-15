# PassMan

PassMan is an offline desktop password manager built as a university project. Each **Book** is a separate encrypted file with its own password. A **Credential Book** holds logins, URLs and notes. A **Dead Drop** holds one read-only message that you can reopen.

> [!WARNING]
> This is an experimental project. Use fictional credentials in a dedicated test folder. The app has no password recovery, and creating a book with an existing filename can replace it. Read the [security notes](docs/SECURITY_MODEL.md) before trying it.

![PassMan showing an example Campus book with five fictional logins and masked passwords](docs/preview.png)

## Run from source

Install **Python 3.12**, **JDK 21** and Git. Check that `java`, `javac` and `jar` are on your PATH. On Windows, install the [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if it is missing. On Linux, the requirements install pywebview's Qt backend.

```sh
git clone https://github.com/notparthreally/PassMan.git
cd PassMan
```

If you downloaded the source ZIP, extract it and open a terminal in the folder containing this README.

### Windows PowerShell

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe scripts\build_java.py
.\.venv\Scripts\python.exe core\main.py
```

### Linux or macOS

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python scripts/build_java.py
.venv/bin/python core/main.py
```

The build creates `core/BookManager.jar` from the Java sources. Rebuild after changing Java code. To launch again, run just the last command for your platform.

## Try a book

1. Click **Choose Directory** and select an empty folder **outside this repository**.
2. Select **New Credential Book**, give it a unique name and choose a test password.
3. Select the book in the sidebar, enter its password and click **Add Entry**. Try searching for the entry, then click **Lock**.
4. To try a single message, use **New Dead Drop** and keep the default file extension so it appears in the sidebar.

Keep backups of anything you want to preserve. **Nuke All Vaults** attempts to delete every recognised book in the selected folder, including books you have never opened.

## How it works

| Path | Responsibility |
| --- | --- |
| [core/main.py](core/main.py) | Starts Java, opens the desktop windows and shuts down the child process |
| [core/frontend](core/frontend) | HTML, CSS, JavaScript, offline fonts and app artwork |
| [core/backend](core/backend) | Python API, credential operations, Argon2id key derivation and AES-256-GCM encryption |
| [core/java](core/java) | Java process that reads and writes encrypted files and preferences |
| [scripts](scripts) and [tests](tests) | Build helper and automated tests |

See the [architecture and diagrams](docs/ARCHITECTURE_BLUEPRINT.md) for the flow of a save operation. The [contribution guide](CONTRIBUTING.md) covers testing and the [security policy](SECURITY.md) covers reporting issues.

## License

Copyright © 2026 notparthreally and PassMan contributors.

PassMan is free software under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). It comes without warranty.

The bundled EB Garamond and Funnel Display fonts retain their [SIL Open Font License 1.1](core/frontend/assets/fonts/OFL.txt). The app uses a locally installed monospace font for credential fields. Separately installed dependencies retain their own licenses.
