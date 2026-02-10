import os, secrets

def secure_wipe(path):
    if not os.path.exists(path):
        return

    size = os.path.getsize(path)
    with open(path, "r+b") as f:
        f.write(secrets.token_bytes(size))
        f.flush()
        os.fsync(f.fileno())

    os.remove(path)
