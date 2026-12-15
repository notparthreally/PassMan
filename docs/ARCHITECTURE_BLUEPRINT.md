# How PassMan saves a credential

PassMan runs on one computer. The desktop UI calls Python through pywebview. Python starts a Java process for file operations and exchanges one JSON object per line over standard input and output. The Java process needs a filename and an encrypted payload to store a book.

```mermaid
sequenceDiagram
    participant UI as Desktop UI
    participant P as Python
    participant J as Java
    participant D as Local folder
    UI->>P: Add an entry to an unlocked book
    P->>J: read_book with filename
    J->>D: Read encrypted file
    D-->>J: Bytes
    J-->>P: Base64 payload
    P->>P: Decrypt, validate and append
    P->>P: Encrypt the updated book
    P->>J: write_book with filename and Base64 payload
    J->>D: Write temporary file and replace book
    J-->>P: Confirm write
    P-->>UI: Return updated entries
```

The Python bridge assigns each request an ID and checks the ID in the response. It serialises individual calls with a lock. A read followed by a write spans multiple calls, so use one app instance per folder.

## Code to follow

1. [app.js](../core/frontend/app.js) sends form data to [UIAPI](../core/backend/ui_api.py).
2. [credential_book.py](../core/backend/books/credential_book.py) validates entries and assigns UUIDs. [dead_drop_book.py](../core/backend/books/dead_drop_book.py) handles the separate single-message format.
3. [core.py](../core/backend/crypto/core.py) derives a key from the book password and encrypts the JSON document.
4. [java_ipc.py](../core/backend/java_ipc.py) talks to [IPCHandler.java](../core/java/IPCHandler.java). [BookStore.java](../core/java/BookStore.java) decodes Base64, writes the encrypted bytes and moves the temporary file into place.

## Files created at runtime

| File | Contents |
| --- | --- |
| `core/BookManager.jar` | Locally compiled Java storage process |
| `core/passman_config.json` | Plaintext folder path and theme, saved beside the JAR |
| `.passman_root` | Marker placed in the selected folder |
| `*.passmanbook` | Encrypted JSON containing a list of credentials |
| `*.passmandeaddrop` | Encrypted JSON containing one message |

The file picker chooses a folder, and the sidebar lists the two recognised suffixes. A custom-named dead drop without either suffix stays on disk but will be absent from the list. To display it again, give the file the `.passmandeaddrop` extension and reopen the folder.

## Editable diagrams

Open the [deployment diagram](diagrams/deployment.drawio) or [class and module diagram](diagrams/classes.drawio) in diagrams.net. These views summarise the university project. The source files above define the complete method signatures.

[Back to the README](../README.md)
