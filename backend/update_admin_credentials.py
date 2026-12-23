from getpass import getpass
from app.database import SessionLocal
from app.models import Admin
from app.security import verify_password, hash_password

db = SessionLocal()

try:
    admin = db.query(Admin).filter(Admin.id == 1).first()

    if not admin or not admin.is_active:
        print("ERROR: Active admin account not found.")
        raise SystemExit(1)

    print("AIT Campus360 - Admin Credential Update")
    print("----------------------------------------")

    current_password = getpass("Enter current admin password: ")

    if not verify_password(current_password, admin.hashed_password):
        print("ERROR: Current password is incorrect. No changes made.")
        raise SystemExit(1)

    new_username = input("Enter your new admin username: ").strip()

    if not new_username or len(new_username) > 100:
        print("ERROR: Username must contain 1 to 100 characters.")
        raise SystemExit(1)

    existing = db.query(Admin).filter(
        Admin.username == new_username,
        Admin.id != admin.id
    ).first()

    if existing:
        print("ERROR: That username is already in use.")
        raise SystemExit(1)

    new_password = getpass("Enter your new password (minimum 12 characters): ")

    if len(new_password) < 12:
        print("ERROR: Password must be at least 12 characters.")
        raise SystemExit(1)

    confirm_password = getpass("Confirm your new password: ")

    if new_password != confirm_password:
        print("ERROR: Passwords do not match. No changes made.")
        raise SystemExit(1)

    admin.username = new_username
    admin.hashed_password = hash_password(new_password)

    db.commit()

    print("\nSUCCESS: Existing admin credentials updated!")
    print("Admin ID:", admin.id)
    print("Account remains active.")
    print("Please sign in again using your new credentials.")

except SystemExit:
    db.rollback()
    raise
except Exception as error:
    db.rollback()
    print("ERROR: Update failed:", str(error))
finally:
    db.close()
