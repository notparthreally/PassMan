# PassMan Architecture Blueprint

This document defines a module layout that keeps Java meaningful today and replaceable by Rust later.

## Goals
- Use Java in a meaningful way (core crypto + domain logic).
- Keep all user data handling zero-knowledge from any remote service.
- Make modules small and explainable for code review.
- Allow a future Rust core without rewriting frontends.

## High-Level Design (Ports and Adapters)

```text
[Desktop UI/Web UI/CLI]
          |
          v
   Application Ports (stable contract)
          |
          v
   Core Engine (Java today, Rust tomorrow)
          |
   +------+------------------+
   |                         |
   v                         v
Local Encrypted Store   Optional Sync Transport
(only ciphertext)       (only ciphertext + metadata)
```

### Why this shape
- UIs only call use-cases (ports), never crypto primitives directly.
- Core engine becomes the single audited security boundary.
- Replacing Java with Rust only swaps the core engine implementation behind the same port contract.

## Module Boundaries

## 1) `passman-core-contract` (language-neutral contract)
Defines all core operations and DTOs. Keep this stable.

**Use-cases**
- `CreateVault`
- `UnlockVaultSession`
- `CreateEntry`
- `ReadEntry`
- `UpdateEntry`
- `DeleteEntry`
- `RotateMasterKey`
- `ExportEncryptedBackup`
- `ImportEncryptedBackup`

**Rules**
- Inputs/outputs are plain data structures.
- No filesystem code here.
- No UI state here.

## 2) `passman-core-java` (current required language)
Meaningful Java implementation of:
- key derivation
- authenticated encryption
- key hierarchy management
- domain invariants and use-case orchestration

**Not in this module**
- UI widgets
- network transport
- storage format tied to one frontend framework

## 3) `passman-storage-local`
- Reads/writes encrypted blobs only.
- Cannot decrypt data.
- Should not import crypto keys from UI or env.

## 4) `passman-sync` (optional)
- Push/pull encrypted blobs.
- Server stores ciphertext + version metadata only.
- No plaintext fields, no derived secrets, no recovery keys server-side.

## 5) `passman-ui-*`
- `passman-ui-desktop`
- `passman-ui-web`
- `passman-ui-cli`

Each UI calls contract use-cases, never raw crypto.

## Replace Java with Rust Later

Use one stable boundary now:
- Option A: local gRPC/IPC service (`CoreService`) with strict protobuf contract.
- Option B: native library ABI wrapper with thin adapters.

Preferred for clarity: **Option A (IPC/gRPC)**.
- Easy code review (request/response flows are explicit).
- Process isolation possible.
- Java and Rust can both implement the same service contract.

## Suggested Folder Layout

```text
/docs
/core-contract
/core-java
/storage-local
/sync
/ui-desktop
/ui-web
/ui-cli
```

## Code Review Checklist (Module Clarity)

Every PR should answer:
1. Which module changed?
2. Which use-case changed?
3. Did contract types change?
4. Did security invariants change?
5. Is there a test for each changed use-case path?

