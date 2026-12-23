
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Admin
from app.security import (
    verify_password,
    create_access_token,
    get_current_admin
)

router = APIRouter(
    prefix="/api/auth",
    tags=["Admin Authentication"]
)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str
    username: str


@router.post("/login", response_model=LoginResponse)
def admin_login(
    credentials: LoginRequest,
    db: Session = Depends(get_db)
):
    admin = db.query(Admin).filter(
        Admin.username == credentials.username
    ).first()

    if (
        not admin
        or not admin.is_active
        or not verify_password(
            credentials.password,
            admin.hashed_password
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password."
        )

    token = create_access_token(admin.username)

    return {
        "access_token": token,
        "token_type": "bearer",
        "username": admin.username
    }


@router.get("/me")
def get_admin_profile(
    current_admin: Admin = Depends(get_current_admin)
):
    return {
        "id": current_admin.id,
        "username": current_admin.username,
        "is_active": current_admin.is_active
    }
