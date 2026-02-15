# PassMan

**PassMan** is an experimental, offline-first password and secure-message manager.

**Status:** Alpha `v0.0.1`  
This build is a functional prototype. Expect rough edges.

---

## Features
- Encrypted credential vaults ("Books")
- Encrypted single-message dead drops
- Local-only storage
- Java launcher + embedded Python backend
- HTML/CSS frontend via pywebview

---

## Tech Stack
- Python 3.12 (zipapp)
- pywebview
- Argon2 + AES-GCM
- Java launcher
- HTML / CSS / JS frontend

---

## Running (Dev)
```bash
# Build Python app
cd core
python -m zipapp . -o passman.pyz -m main:main

# Run
runtime/python/python.exe runtime/passman.pyz


## Architecture and Security Docs
- Architecture blueprint: `docs/ARCHITECTURE_BLUEPRINT.md`
- Security model: `docs/SECURITY_MODEL.md`

