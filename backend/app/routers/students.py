
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..security import get_current_admin


router = APIRouter(
    prefix="/api/students",
    tags=["Students"],
    dependencies=[Depends(get_current_admin)]
)


@router.post(
    "",
    response_model=schemas.StudentRead,
    status_code=status.HTTP_201_CREATED
)
def create_student(
    payload: schemas.StudentCreate,
    db: Session = Depends(get_db)
):
    student = models.Student(**payload.model_dump())

    db.add(student)

    try:
        db.commit()
        db.refresh(student)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Roll number or email already exists. Use a unique value."
        )

    return student


@router.get("", response_model=list[schemas.StudentRead])
def list_students(
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db)
):
    query = db.query(models.Student)

    if search and search.strip():
        term = f"%{search.strip()}%"

        query = query.filter(
            or_(
                models.Student.full_name.ilike(term),
                models.Student.roll_number.ilike(term),
                models.Student.email.ilike(term),
                models.Student.department.ilike(term),
                models.Student.course_title.ilike(term)
            )
        )

    return query.order_by(models.Student.id.desc()).all()


@router.get("/{student_id}", response_model=schemas.StudentRead)
def get_student(
    student_id: int,
    db: Session = Depends(get_db)
):
    student = db.get(models.Student, student_id)

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found."
        )

    return student


@router.put("/{student_id}", response_model=schemas.StudentRead)
def update_student(
    student_id: int,
    payload: schemas.StudentUpdate,
    db: Session = Depends(get_db)
):
    student = db.get(models.Student, student_id)

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found."
        )

    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(student, key, value)

    try:
        db.commit()
        db.refresh(student)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Another student already uses that roll number or email."
        )

    return student


@router.delete(
    "/{student_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_student(
    student_id: int,
    db: Session = Depends(get_db)
):
    student = db.get(models.Student, student_id)

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found."
        )

    # Check whether billing records exist.
    has_invoice = db.query(models.FeeInvoice.id).filter(
        models.FeeInvoice.student_id == student_id
    ).first()

    has_payment = db.query(models.FeePayment.id).filter(
        models.FeePayment.student_id == student_id
    ).first()

    if has_invoice or has_payment:
        raise HTTPException(
            status_code=409,
            detail=(
                "This student cannot be deleted because billing "
                "records (invoices or payments) are linked to this student. "
                "Preserve the student record for billing history."
            )
        )

    try:
        db.delete(student)
        db.commit()

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=(
                "This student cannot be deleted because other records "
                "are linked to this student."
            )
        )

    return None
