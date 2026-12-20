#!/usr/bin/env python3
"""
Generate a bcrypt hash for ADMIN_PASSWORD_HASH in backend/.env.

Usage:
    python3 backend/scripts/hash_password.py
"""
import getpass
import sys

try:
    import bcrypt
except ImportError:
    print("Error: bcrypt is not installed. Run: pip install -r backend/requirements.txt", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    password = getpass.getpass("Enter new admin password: ")
    if not password:
        print("Error: password cannot be empty.", file=sys.stderr)
        return 1
    if len(password) < 12:
        print("Warning: consider using a password of at least 12 characters.", file=sys.stderr)

    confirm = getpass.getpass("Confirm admin password: ")
    if password != confirm:
        print("Error: passwords do not match.", file=sys.stderr)
        return 1

    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    print("\nAdd this line to backend/.env (and remove plain ADMIN_PASSWORD if set):")
    print(f"ADMIN_PASSWORD_HASH={hashed}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
