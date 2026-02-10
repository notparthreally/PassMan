import os

def save(root, name, data):
    with open(os.path.join(root, name), "wb") as f:
        f.write(data)

def load(root, name):
    with open(os.path.join(root, name), "rb") as f:
        return f.read()
