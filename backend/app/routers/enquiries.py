
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from .. import models, schemas
from ..security import get_current_admin


router = APIRouter(
    prefix="/api/enquiries",
    tags=["Student Enquiries"],
    dependencies=[Depends(get_current_admin)]
)

VALID_STATUSES = {"Enquiry", "Follow-up", "Joined", "Not Joined"}


@router.post(
    "",
    response_model=schemas.StudentEnquiryRead,
    status_code=status.HTTP_201_CREATED
)
def create_enquiry(
    payload: schemas.StudentEnquiryCreate,
    db: Session = Depends(get_db)
):
    data = payload.model_dump(exclude_unset=True)

    if data.get("enquiry_date") is None:
        data.pop("enquiry_date", None)

    enquiry = models.StudentEnquiry(**data)

    db.add(enquiry)
    db.commit()
    db.refresh(enquiry)

    return enquiry


@router.get("", response_model=list[schemas.StudentEnquiryRead])
def list_enquiries(
    search: str | None = Query(default=None, max_length=120),
    enquiry_status: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db)
):
    query = db.query(models.StudentEnquiry)

    if search and search.strip():
        term = f"%{search.strip()}%"

        query = query.filter(
            or_(
                models.StudentEnquiry.full_name.ilike(term),
                models.StudentEnquiry.mobile_number.ilike(term),
                models.StudentEnquiry.email.ilike(term),
                models.StudentEnquiry.course_interested.ilike(term),
                models.StudentEnquiry.qualification.ilike(term)
            )
        )

    if enquiry_status:
        if enquiry_status not in VALID_STATUSES:
            raise HTTPException(
                status_code=400,
                detail="Invalid enquiry status."
            )

        query = query.filter(
            models.StudentEnquiry.status == enquiry_status
        )

    return query.order_by(
        models.StudentEnquiry.id.desc()
    ).all()


@router.get("/{enquiry_id}", response_model=schemas.StudentEnquiryRead)
def get_enquiry(
    enquiry_id: int,
    db: Session = Depends(get_db)
):
    enquiry = db.get(models.StudentEnquiry, enquiry_id)

    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    return enquiry


@router.put("/{enquiry_id}", response_model=schemas.StudentEnquiryRead)
def update_enquiry(
    enquiry_id: int,
    payload: schemas.StudentEnquiryUpdate,
    db: Session = Depends(get_db)
):
    enquiry = db.get(models.StudentEnquiry, enquiry_id)

    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    if enquiry.joined_student_id is not None:
        raise HTTPException(
            status_code=409,
            detail="This enquiry has already been converted into a student."
        )

    data = payload.model_dump(exclude_unset=True)

    new_status = data.get("status", enquiry.status)

    if new_status is not None and new_status not in VALID_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Status must be Enquiry, Follow-up, Joined, or Not Joined."
        )

    reason = data.get("not_joined_reason", enquiry.not_joined_reason)

    if new_status == "Not Joined" and not (reason and reason.strip()):
        raise HTTPException(
            status_code=400,
            detail="Please provide a reason for not joining."
        )

    if new_status != "Not Joined":
        data["not_joined_reason"] = None

    for key, value in data.items():
        setattr(enquiry, key, value)

    db.commit()
    db.refresh(enquiry)

    return enquiry


@router.post(
    "/{enquiry_id}/convert",
    response_model=schemas.StudentRead,
    status_code=status.HTTP_201_CREATED
)
def convert_enquiry_to_student(
    enquiry_id: int,
    payload: schemas.StudentEnquiryConvert,
    db: Session = Depends(get_db)
):
    enquiry = (
        db.query(models.StudentEnquiry)
        .filter(models.StudentEnquiry.id == enquiry_id)
        .with_for_update()
        .first()
    )

    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    if enquiry.status != "Joined":
        raise HTTPException(
            status_code=400,
            detail="Change the enquiry status to Joined before conversion."
        )

    if enquiry.joined_student_id is not None:
        raise HTTPException(
            status_code=409,
            detail="This enquiry has already been converted."
        )

    student_email = payload.email or enquiry.email

    if not student_email:
        raise HTTPException(
            status_code=400,
            detail="An email address is required to create the student."
        )

    existing_student = db.query(models.Student).filter(
        or_(
            models.Student.roll_number == payload.roll_number,
            models.Student.email == str(student_email)
        )
    ).first()

    if existing_student:
        raise HTTPException(
            status_code=409,
            detail="Roll number or email already exists. Use unique values."
        )

    student = models.Student(
        roll_number=payload.roll_number,
        full_name=enquiry.full_name,
        email=str(student_email),
        department=payload.department,
        course_title=enquiry.course_interested
    )

    try:
        db.add(student)
        db.flush()

        enquiry.joined_student_id = student.id

        db.commit()
        db.refresh(student)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Roll number or email already exists."
        )

    return student


@router.delete(
    "/{enquiry_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_enquiry(
    enquiry_id: int,
    db: Session = Depends(get_db)
):
    enquiry = db.get(models.StudentEnquiry, enquiry_id)

    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    if enquiry.joined_student_id is not None:
        raise HTTPException(
            status_code=409,
            detail="A converted enquiry cannot be deleted."
        )

    db.delete(enquiry)
    db.commit()

    return None
