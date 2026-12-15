# Contributing to PassMan

Follow the [setup instructions](README.md#run-from-source) and use an empty test folder outside your checkout. Use fictional credentials throughout development.

## Check your changes

Build the Java helper first. The tests copy it to a temporary directory so they use their own configuration and disposable books.

**Windows PowerShell**

```powershell
.\.venv\Scripts\python.exe scripts\build_java.py
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

**Linux or macOS**

```sh
.venv/bin/python scripts/build_java.py
.venv/bin/python -m unittest discover -s tests -v
```

For UI changes, also launch the app, open a sample book, add an entry and lock it. Check the light and dark themes.

## Submit a change

1. Fork the repository and create a branch for one change.
2. Add a regression test when fixing a bug. Mention any impact on existing books or the file format.
3. Review `git status` and `git diff --cached` before committing. A custom-named dead drop can bypass extension-based ignore rules.
4. Open a pull request against `main`. Explain the change and list the tests you ran. Use sample data for screenshots.

Contributions to the application use [GPL-3.0-only](LICENSE). Preserve third-party notices. For sensitive reports, follow [SECURITY.md](SECURITY.md).
