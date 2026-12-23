
from getpass import getpass

from app.database import SessionLocal
from app.models import Admin
from app.security import hash_password


def create_admin():
    db = SessionLocal()

    try:
        print("\n=== AttendAI V2.0 Admin Creation ===")

        username = input("Enter admin username: ").strip()

        if not username:
            print("ERROR: Username cannot be empty.")
            return

        existing = db.query(Admin).filter(
            Admin.username == username
        ).first()

        if existing:
            print("ERROR: This admin username already exists.")
            return

        password = getpass(
            "Enter password (minimum 12 characters): "
        )

        confirm_password = getpass(
            "Confirm password: "
        )

        if len(password) < 12:
            print("ERROR: Password must contain at least 12 characters.")
            return

        if password != confirm_password:
            print("ERROR: Passwords do not match.")
            return

        admin = Admin(
            username=username,
            hashed_password=hash_password(password),
            is_active=True
        )

        db.add(admin)
        db.commit()

        print("\nSUCCESS: V2.0 admin account created!")

    except Exception as error:
        db.rollback()
        print("\nERROR:", error)

    finally:
        db.close()


if __name__ == "__main__":
    create_admin()
