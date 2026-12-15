<p align="center">
  <img src="core/frontend/assets/logo-transparent.png" alt="PassMan" width="260">
</p>

# PassMan

> its a readme so not a lot of love and care has gone into it and doint  look at tyhe code too closely its shit ik 😭

I built this offline desktop password manager for my final-year project at uni. You type a password into a JavaScript form, Python encrypts it, and Java writes it to a file.

I somehow turned Ctrl+S into a group project.

> [!WARNING]
> **Please use fake credentials.** This is an experimental project. There's no password recovery, and creating a book with an existing filename can overwrite it. Use a separate test folder and read the [security notes](docs/SECURITY_MODEL.md).

![PassMan showing an example Campus book with five fictional logins and masked passwords](docs/preview.png)

## What does it actually do?

- **Credential Books** store logins, URLs and notes. You can add, edit, search, copy and delete entries.
- **Dead Drops** store a single encrypted message. You can read it as many times as you like. I just thought “Dead Drop” sounded cooler than “text file with a password”.

Each Book is a separate file with its own password. Make enough of them and you'll need a password manager.

## Run from source

“Why does a Python app need a JDK?” is an excellent viva question. Next question, please.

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

## Take it for a spin

1. Click **Choose Directory** and select an empty folder **outside this repository**.
2. Select **New Credential Book**, give it a unique name and choose a test password.
3. Select the book in the sidebar, enter its password and click **Add Entry**. Try searching for the entry, then click **Lock**.
4. To try a single message, use **New Dead Drop** and keep the default file extension so it appears in the sidebar.

I found time to add a **Nuke All Vaults** button. Password recovery didn't make the cut.

That button attempts to delete **every recognised book in the selected folder**, including books you've never opened. Keep backups of anything you want to preserve.

## So you looked at the code anyway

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
