# PassMan Security Model (Zero-Knowledge / Zero-Trust)

This document defines a practical security model for PassMan.

## Threat Model
- Attacker may read server database.
- Attacker may intercept network traffic.
- Attacker may exfiltrate one encrypted entry.
- Attacker may compromise one frontend session.

Out of scope (cannot be fully solved by crypto alone):
- Fully compromised endpoint that can read plaintext at unlock time.

## Core Security Principles

1. **Client-side cryptography only**
   - Encryption/decryption/key derivation happen only in client runtime.
   - Server never receives plaintext or master password.

2. **Ciphertext-only backend**
   - Storage and sync layers handle only encrypted blobs and non-sensitive metadata.

3. **Per-entry key isolation**
   - Each vault entry gets a random Data Encryption Key (DEK).
   - Entry ciphertext uses its own DEK.
   - DEK is wrapped by a Key Encryption Key (KEK).

4. **Master key hierarchy**
   - Master password -> KDF -> Root Key
   - Root Key -> KEK(s)
   - KEK -> wraps per-entry DEKs

5. **Forward hardening**
   - Rekey or rotate KEK periodically and on password change.

## Recommended Cryptographic Profile
- KDF: Argon2id (memory-hard, tuned per platform).
- AEAD: AES-256-GCM or XChaCha20-Poly1305.
- Randomness: CSPRNG from platform crypto provider.
- Compare secrets with constant-time comparisons.

## Data Format (Envelope Pattern)

Per-entry envelope should include:
- `version`
- `entry_id`
- `kdf_params_ref` (or vault-level reference)
- `wrapped_dek`
- `nonce`
- `ciphertext`
- `auth_tag` (if not embedded by AEAD format)
- `created_at`, `updated_at`

No plaintext title/username/url should be stored server-side unless user opts-in.

## Compromise Scenarios

### If one entry ciphertext leaks
- Only that entry is at risk of offline attack.
- Other entries remain isolated by distinct DEKs.

### If sync server is breached
- Attacker gets ciphertext only.
- No plaintext and no password-equivalent secrets.

### If frontend is compromised
- Limit blast radius with:
  - short-lived in-memory unlock sessions
  - memory wiping best effort
  - explicit re-auth for sensitive actions
  - optional per-entry second factor (local key slot)

## Zero-Trust Implementation Rules
- Never trust frontend inputs; validate in core use-cases.
- Never expose raw key material outside core boundary.
- Never log secrets, plaintext, or full ciphertext payloads.
- Deny by default for unknown schema versions.

## Engineering Controls
- Versioned schema and migration tests.
- Deterministic test vectors for cross-language compatibility.
- Independent tests for Java core and future Rust core against same vectors.
- Static analysis + dependency review in CI.

## Practical Note
"System cannot know user data" is achievable for remote services and storage.
A local client process that decrypts data must temporarily access plaintext while unlocked.
The goal is minimizing duration, scope, and extractability of plaintext in memory.

