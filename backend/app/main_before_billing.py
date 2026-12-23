
import os
import sys
import asyncio

from pathlib import Path
from datetime import datetime, date, time, timedelta
from zoneinfo import ZoneInfo
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session


# --------------------------------------------------
# ENVIRONMENT CONFIGURATION
# --------------------------------------------------

if getattr(sys, "frozen", False):
    APP_DIR = Path(sys.executable).resolve().parent
else:
    APP_DIR = Path(__file__).resolve().parent.parent

load_dotenv(APP_DIR / ".env", override=False)


# --------------------------------------------------
# DATABASE AND MODELS
# --------------------------------------------------

from .database import Base, engine, SessionLocal
from . import models  # noqa: F401
from .models import Student, Attendance


# --------------------------------------------------
# API ROUTERS
# --------------------------------------------------

from .routers.students import router as students_router
from .routers.attendance import router as attendance_router
from .routers.ai import router as ai_router
from .routers.enquiries import router as enquiries_router
from .routers.auth import router as auth_router
from .routers.excel_import import router as excel_import_router


# --------------------------------------------------
# TIME CONFIGURATION
# --------------------------------------------------

IST = ZoneInfo("Asia/Kolkata")
CLOSING_TIME = time(23, 59)


# --------------------------------------------------
# AUTOMATIC ABSENT MARKING
# --------------------------------------------------

def close_attendance_for_date(target_date: date):
    """
    Mark students without an attendance record as Absent.
    Runs only Monday through Saturday.
    """

    if target_date.weekday() == 6:
        return 0

    db: Session = SessionLocal()

    try:
        students = db.query(Student).all()

        existing_student_ids = {
            record.student_id
            for record in db.query(Attendance.student_id)
            .filter(Attendance.attendance_date == target_date)
            .all()
        }

        missing_records = []

        for student in students:

            # Do not create attendance before registration.
            if (
                student.created_at
                and student.created_at.date() > target_date
            ):
                continue

            if student.id not in existing_student_ids:
                missing_records.append(
                    Attendance(
                        student_id=student.id,
                        attendance_date=target_date,
                        status="Absent",
                        remarks="Automatically marked absent at daily closing."
                    )
                )

        if missing_records:
            db.add_all(missing_records)
            db.commit()

        return len(missing_records)

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


# --------------------------------------------------
# ATTENDANCE CLOSING SCHEDULER
# --------------------------------------------------

async def attendance_closing_scheduler():
    """
    Runs daily at 11:59 PM IST.
    """

    # Catch up previous day after backend restart.
    today = datetime.now(IST).date()
    yesterday = today - timedelta(days=1)

    if yesterday.weekday() != 6:
        try:
            count = close_attendance_for_date(yesterday)

            print(
                f"Attendance catch-up completed for {yesterday}: "
                f"{count} students marked Absent."
            )

        except Exception as error:
            print(f"Attendance catch-up error: {error}")

    while True:

        now = datetime.now(IST)

        target = datetime.combine(
            now.date(),
            CLOSING_TIME,
            tzinfo=IST
        )

        if now >= target:
            target += timedelta(days=1)

        seconds_until_closing = (target - now).total_seconds()

        await asyncio.sleep(seconds_until_closing)

        closing_date = datetime.now(IST).date()

        try:
            count = close_attendance_for_date(closing_date)

            print(
                f"Daily attendance closed for {closing_date}. "
                f"{count} students marked Absent."
            )

        except Exception as error:
            print(f"Daily attendance closing error: {error}")


# --------------------------------------------------
# FASTAPI LIFESPAN
# --------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):

    Base.metadata.create_all(bind=engine)

    scheduler_task = asyncio.create_task(
        attendance_closing_scheduler()
    )

    yield

    scheduler_task.cancel()

    try:
        await scheduler_task

    except asyncio.CancelledError:
        pass


# --------------------------------------------------
# FASTAPI APPLICATION
# --------------------------------------------------

app = FastAPI(
    title="Student Attendance Management API",
    description="Student management, attendance, AI assistant, and enquiry management system.",
    version="0.3.0",
    lifespan=lifespan,
)


# --------------------------------------------------
# CORS CONFIGURATION
# --------------------------------------------------

origins = [
    item.strip()
    for item in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if item.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.get("/health")
def health():

    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))

    return {
        "status": "ok",
        "database": "connected",
        "version": "0.3.0"
    }


# --------------------------------------------------
# REGISTER API ROUTERS
# --------------------------------------------------

app.include_router(auth_router)
app.include_router(students_router)
app.include_router(attendance_router)
app.include_router(ai_router)
app.include_router(enquiries_router)
app.include_router(excel_import_router)
