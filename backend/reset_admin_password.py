
from getpass import getpass

from app.database import SessionLocal
from app.models import Admin
from app.security import hash_password


def reset_password():
    db = SessionLocal()

    try:
        username = "Balaji"

        admin = db.query(Admin).filter(
            Admin.username == username
        ).first()

        if not admin:
            print("ERROR: Admin account not found.")
            return

        print("=== AttendAI V2.0 Password Reset ===")

        new_password = getpass(
            "Enter your NEW password (minimum 12 characters): "
        )

        confirm_password = getpass(
            "Confirm your NEW password: "
        )

        if len(new_password) < 12:
            print("ERROR: Password must contain at least 12 characters.")
            return

        if new_password != confirm_password:
            print("ERROR: Passwords do not match.")
            return

        admin.hashed_password = hash_password(new_password)

        db.commit()

        print("\nSUCCESS: Admin password reset successfully!")
        print("Username: Balaji")
        print("Your new password is the one you just entered.")

    except Exception as error:
        db.rollback()
        print("ERROR:", error)

    finally:
        db.close()


if __name__ == "__main__":
    reset_password()
