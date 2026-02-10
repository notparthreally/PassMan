from backend.crypto.core import encrypt, decrypt

def create(password):
    return encrypt(
        {"type": "credentials", "entries": []},
        password
    )

def open(blob, password):
    return decrypt(blob, password)
