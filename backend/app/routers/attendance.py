
from datetime import date, datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Attendance, Student
from ..security import get_current_admin


router = APIRouter(
    prefix="/api/attendance",
    tags=["Attendance"],
    dependencies=[Depends(get_current_admin)]
)


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class AttendanceCreate(BaseModel):
    student_id: int
    attendance_date: Optional[date] = None
    status: Literal["Present", "Absent", "Late"] = "Present"
    remarks: Optional[str] = None


class CheckInCreate(BaseModel):
    student_id: int
    attendance_date: Optional[date] = None
    status: Literal["Present", "Late"] = "Present"


class CheckOutCreate(BaseModel):
    student_id: int
    attendance_date: Optional[date] = None


class AttendanceUpdate(BaseModel):
    status: Optional[Literal["Present", "Absent", "Late"]] = None
    remarks: Optional[str] = None
    check_in_time: Optional[datetime] = None
    check_out_time: Optional[datetime] = None


# --------------------------------------------------
# HELPER: WORKING HOURS
# --------------------------------------------------

def get_working_hours(check_in, check_out):
    if not check_in or not check_out:
        return None

    total_minutes = int(
        (check_out - check_in).total_seconds() // 60
    )

    if total_minutes < 0:
        return None

    hours = total_minutes // 60
    minutes = total_minutes % 60

    return f"{hours}h {minutes}m"


# --------------------------------------------------
# HELPER: ATTENDANCE RESPONSE
# --------------------------------------------------

def attendance_response(attendance, student=None):
    result = {
        "id": attendance.id,
        "student_id": attendance.student_id,
        "attendance_date": attendance.attendance_date,
        "status": attendance.status,
        "remarks": attendance.remarks,
        "check_in_time": attendance.check_in_time,
        "check_out_time": attendance.check_out_time,
        "working_hours": get_working_hours(
            attendance.check_in_time,
            attendance.check_out_time
        )
    }

    if student:
        result["student_name"] = student.full_name
        result["roll_number"] = student.roll_number

    return result


# --------------------------------------------------
# MANUAL ATTENDANCE MARKING
# --------------------------------------------------

@router.post("/")
def mark_attendance(
    attendance_data: AttendanceCreate,
    db: Session = Depends(get_db)
):
    student = db.query(Student).filter(
        Student.id == attendance_data.student_id
    ).first()

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found"
        )

    attendance_date = (
        attendance_data.attendance_date or date.today()
    )

    attendance = Attendance(
        student_id=attendance_data.student_id,
        attendance_date=attendance_date,
        status=attendance_data.status,
        remarks=attendance_data.remarks
    )

    db.add(attendance)

    try:
        db.commit()
        db.refresh(attendance)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Attendance already marked for this student on this date"
        )

    return {
        "message": "Attendance marked successfully",
        **attendance_response(attendance)
    }


# --------------------------------------------------
# STUDENT CHECK-IN
# --------------------------------------------------

@router.post("/check-in")
def student_check_in(
    data: CheckInCreate,
    db: Session = Depends(get_db)
):
    student = db.query(Student).filter(
        Student.id == data.student_id
    ).first()

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found"
        )

    attendance_date = data.attendance_date or date.today()

    attendance = db.query(Attendance).filter(
        Attendance.student_id == data.student_id,
        Attendance.attendance_date == attendance_date
    ).first()

    if attendance and attendance.check_in_time:
        raise HTTPException(
            status_code=409,
            detail="Student has already checked in today"
        )

    current_time = datetime.now()

    if not attendance:
        attendance = Attendance(
            student_id=data.student_id,
            attendance_date=attendance_date,
            status=data.status,
            check_in_time=current_time
        )
        db.add(attendance)
    else:
        attendance.status = data.status
        attendance.check_in_time = current_time

    db.commit()
    db.refresh(attendance)

    return {
        "message": "Student checked in successfully",
        "student_name": student.full_name,
        **attendance_response(attendance)
    }


# --------------------------------------------------
# STUDENT CHECK-OUT
# --------------------------------------------------

@router.post("/check-out")
def student_check_out(
    data: CheckOutCreate,
    db: Session = Depends(get_db)
):
    student = db.query(Student).filter(
        Student.id == data.student_id
    ).first()

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found"
        )

    attendance_date = data.attendance_date or date.today()

    attendance = db.query(Attendance).filter(
        Attendance.student_id == data.student_id,
        Attendance.attendance_date == attendance_date
    ).first()

    if not attendance or not attendance.check_in_time:
        raise HTTPException(
            status_code=400,
            detail="Student must check in before checking out"
        )

    if attendance.check_out_time:
        raise HTTPException(
            status_code=409,
            detail="Student has already checked out today"
        )

    current_time = datetime.now()

    if current_time < attendance.check_in_time:
        raise HTTPException(
            status_code=400,
            detail="Check-out time cannot be earlier than check-in time"
        )

    attendance.check_out_time = current_time

    db.commit()
    db.refresh(attendance)

    return {
        "message": "Student checked out successfully",
        "student_name": student.full_name,
        **attendance_response(attendance)
    }


# --------------------------------------------------
# GET ALL ATTENDANCE RECORDS
# --------------------------------------------------

@router.get("/")
def get_attendance(
    attendance_date: Optional[date] = Query(default=None),
    student_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db)
):
    query = (
        db.query(Attendance, Student)
        .join(Student, Attendance.student_id == Student.id)
    )

    if attendance_date:
        query = query.filter(
            Attendance.attendance_date == attendance_date
        )

    if student_id:
        query = query.filter(
            Attendance.student_id == student_id
        )

    records = query.order_by(
        Attendance.attendance_date.desc()
    ).all()

    return [
        attendance_response(attendance, student)
        for attendance, student in records
    ]


# --------------------------------------------------
# EDIT ATTENDANCE RECORD
# --------------------------------------------------

@router.patch("/{attendance_id}")
def update_attendance(
    attendance_id: int,
    data: AttendanceUpdate,
    db: Session = Depends(get_db)
):
    attendance = db.query(Attendance).filter(
        Attendance.id == attendance_id
    ).first()

    if not attendance:
        raise HTTPException(
            status_code=404,
            detail="Attendance record not found"
        )

    update_data = data.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="Please provide at least one field to update"
        )

    new_check_in = update_data.get(
        "check_in_time",
        attendance.check_in_time
    )

    new_check_out = update_data.get(
        "check_out_time",
        attendance.check_out_time
    )

    if new_check_out and not new_check_in:
        raise HTTPException(
            status_code=400,
            detail="Check-in time is required when check-out time is set"
        )

    if (
        new_check_in
        and new_check_out
        and new_check_out < new_check_in
    ):
        raise HTTPException(
            status_code=400,
            detail="Check-out time cannot be earlier than check-in time"
        )

    for field, value in update_data.items():
        setattr(attendance, field, value)

    try:
        db.commit()
        db.refresh(attendance)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Unable to update attendance record"
        )

    student = db.query(Student).filter(
        Student.id == attendance.student_id
    ).first()

    return {
        "message": "Attendance updated successfully",
        **attendance_response(attendance, student)
    }


# --------------------------------------------------
# DELETE ATTENDANCE RECORD
# --------------------------------------------------

@router.delete("/{attendance_id}")
def delete_attendance(
    attendance_id: int,
    db: Session = Depends(get_db)
):
    attendance = db.query(Attendance).filter(
        Attendance.id == attendance_id
    ).first()

    if not attendance:
        raise HTTPException(
            status_code=404,
            detail="Attendance record not found"
        )

    deleted_id = attendance.id
    student_id = attendance.student_id

    db.delete(attendance)
    db.commit()

    return {
        "message": "Attendance record deleted successfully",
        "attendance_id": deleted_id,
        "student_id": student_id
    }


# --------------------------------------------------
# INDIVIDUAL STUDENT ATTENDANCE REPORT
# --------------------------------------------------

@router.get("/student/{student_id}/report")
def get_student_attendance_report(
    student_id: int,
    db: Session = Depends(get_db)
):
    student = db.query(Student).filter(
        Student.id == student_id
    ).first()

    if not student:
        raise HTTPException(
            status_code=404,
            detail="Student not found"
        )

    records = db.query(Attendance).filter(
        Attendance.student_id == student_id
    ).order_by(
        Attendance.attendance_date.desc()
    ).all()

    total_days = len(records)

    present_days = sum(
        1 for record in records
        if record.status == "Present"
    )

    absent_days = sum(
        1 for record in records
        if record.status == "Absent"
    )

    late_days = sum(
        1 for record in records
        if record.status == "Late"
    )

    attended_days = present_days + late_days

    percentage = (
        round((attended_days / total_days) * 100, 2)
        if total_days > 0 else 0
    )

    return {
        "student_id": student.id,
        "student_name": student.full_name,
        "roll_number": student.roll_number,
        "total_days": total_days,
        "present_days": present_days,
        "absent_days": absent_days,
        "late_days": late_days,
        "attendance_percentage": percentage,
        "records": [
            {
                "id": record.id,
                "date": record.attendance_date,
                "status": record.status,
                "remarks": record.remarks,
                "check_in_time": record.check_in_time,
                "check_out_time": record.check_out_time,
                "working_hours": get_working_hours(
                    record.check_in_time,
                    record.check_out_time
                )
            }
            for record in records
        ]
    }

# --------------------------------------------------
# LOW ATTENDANCE ALERTS
# --------------------------------------------------

@router.get("/low-attendance")
def get_low_attendance_alerts(
    threshold: float = Query(default=75.0, ge=0, le=100),
    db: Session = Depends(get_db)
):
    today = date.today()

    students = db.query(Student).order_by(
        Student.full_name.asc()
    ).all()

    records = (
        db.query(Attendance, Student)
        .join(Student, Attendance.student_id == Student.id)
        .filter(Attendance.attendance_date <= today)
        .all()
    )

    attendance_map = {}

    for attendance, student in records:
        if student.id not in attendance_map:
            attendance_map[student.id] = {
                "student": student,
                "total_days": 0,
                "present_days": 0,
                "absent_days": 0,
                "late_days": 0
            }

        stats = attendance_map[student.id]
        stats["total_days"] += 1

        if attendance.status == "Present":
            stats["present_days"] += 1
        elif attendance.status == "Absent":
            stats["absent_days"] += 1
        elif attendance.status == "Late":
            stats["late_days"] += 1

    alerts = []
    students_without_records = []

    for student in students:
        stats = attendance_map.get(student.id)

        if not stats:
            students_without_records.append({
                "student_id": student.id,
                "student_name": student.full_name,
                "roll_number": student.roll_number
            })
            continue

        total_days = stats["total_days"]
        attended_days = (
            stats["present_days"] + stats["late_days"]
        )

        percentage = round(
            (attended_days / total_days) * 100,
            2
        )

        if percentage < threshold:
            alerts.append({
                "student_id": student.id,
                "student_name": student.full_name,
                "roll_number": student.roll_number,
                "department": student.department,
                "course_title": student.course_title,
                "total_days": total_days,
                "present_days": stats["present_days"],
                "absent_days": stats["absent_days"],
                "late_days": stats["late_days"],
                "attendance_percentage": percentage,
                "alert_level": (
                    "Critical" if percentage < 50 else "Warning"
                )
            })

    alerts.sort(
        key=lambda item: item["attendance_percentage"]
    )

    return {
        "threshold": threshold,
        "total_students_evaluated": len(attendance_map),
        "low_attendance_count": len(alerts),
        "students_without_records": students_without_records,
        "alerts": alerts
    }
