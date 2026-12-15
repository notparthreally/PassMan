# Security notes

PassMan is a learning project. Use sample data. The implementation has no claim of an independent security audit.

## What a book contains

Python serialises each book into one JSON document and encrypts the complete document on every save. [The implementation](../core/backend/crypto/core.py) derives a 32-byte key with Argon2id using 65,536 KiB of memory, three iterations and two lanes. It generates a new salt and nonce for each encryption.

| Byte offset | Content |
| --- | --- |
| 0–15 | 16-byte salt |
| 16–27 | 12-byte AES-GCM nonce |
| 28 to end | AES-256-GCM ciphertext with its 16-byte authentication tag |

A wrong password or changed ciphertext can cause authentication to fail. Each book has one key for all its entries. The file has no version field or record of the derivation parameters. Changing those parameters requires a compatibility or migration plan.

## What remains visible

- File names, sizes, timestamps and the selected directory are visible on the computer. The theme and directory path are stored as plaintext. Diagnostic output may include paths.
- While a book is open, the UI can access the password and decrypted entries. Locking the view does not guarantee that the webview, memory or clipboard has been cleared.
- Someone with a copy of a book can try guesses offline. There is no account service, password reset or recovery key.
- The app has no built-in sync. Choosing a cloud-synced folder can still cause the operating system or another application to copy files.

## Safe evaluation

Use a new, private folder outside your checkout. Avoid shared directories and symbolic links. Choose unique book names because a write can replace an existing file. Use a single app instance.

Deletion attempts to overwrite files before removing them. Copies in backups, snapshots or other storage layers can survive. The bulk action targets recognised file extensions and the folder marker. Custom-named drops can remain.

[Report a security concern](../SECURITY.md) · [Back to the README](../README.md)
