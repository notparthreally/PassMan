from backend.crypto.core import encrypt, decrypt

def create(message, password):
    return encrypt(
        {"type": "dead_drop", "message": message},
        password
    )

def open(blob, password):
    return decrypt(blob, password)["message"]
