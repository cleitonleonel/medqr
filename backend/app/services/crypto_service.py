"""AES-256-GCM com chave derivada de senha (PBKDF2-HMAC-SHA256).

Formato do blob: salt(16) | nonce(12) | ciphertext+tag(16). A senha NUNCA vai no QR.
O mesmo algoritmo existe no frontend (WebCrypto) para leitura offline.
"""
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

PBKDF2_ITERATIONS = 200_000
SALT_LEN, NONCE_LEN = 16, 12


class DecryptionError(ValueError):
    pass


def _key(passphrase: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=PBKDF2_ITERATIONS)
    return kdf.derive(passphrase.encode("utf-8"))


def encrypt(data: bytes, passphrase: str, aad: bytes) -> bytes:
    salt, nonce = os.urandom(SALT_LEN), os.urandom(NONCE_LEN)
    return salt + nonce + AESGCM(_key(passphrase, salt)).encrypt(nonce, data, aad)


def decrypt(blob: bytes, passphrase: str, aad: bytes) -> bytes:
    if len(blob) < SALT_LEN + NONCE_LEN + 16:
        raise DecryptionError("Conteúdo criptografado truncado.")
    salt, nonce, ct = blob[:SALT_LEN], blob[SALT_LEN : SALT_LEN + NONCE_LEN], blob[SALT_LEN + NONCE_LEN :]
    try:
        return AESGCM(_key(passphrase, salt)).decrypt(nonce, ct, aad)
    except InvalidTag as e:
        raise DecryptionError("Senha incorreta ou dados adulterados.") from e
