# SPDX-License-Identifier: GPL-3.0-only
import os, json
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from argon2.low_level import hash_secret_raw, Type

def derive_key(password, salt):
    return hash_secret_raw(
        password.encode(),
        salt,
        time_cost=3,
        memory_cost=65536,
        parallelism=2,
        hash_len=32,
        type=Type.ID
    )

def encrypt(data, password):
    salt = os.urandom(16)
    nonce = os.urandom(12)
    key = derive_key(password, salt)
    aes = AESGCM(key)
    blob = aes.encrypt(nonce, json.dumps(data).encode(), None)
    return salt + nonce + blob

def decrypt(blob, password):
    salt = blob[:16]
    nonce = blob[16:28]
    body = blob[28:]
    key = derive_key(password, salt)
    aes = AESGCM(key)
    return json.loads(aes.decrypt(nonce, body, None))
