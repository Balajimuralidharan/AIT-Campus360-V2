
from datetime import date

from sqlalchemy import (
    Column,
    DateTime,
    Integer,
    String,
    Date,
    ForeignKey,
    UniqueConstraint,
    Boolean,
    Numeric,
    func
)

from .database import Base


# ==========================================
# STUDENT MODEL
# ==========================================

class Student(Base):
    __tablename__ = "students"

    id = Column(Integer, primary_key=True, index=True)

    roll_number = Column(String(30), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False, index=True)
    email = Column(String(150), unique=True, nullable=False, index=True)
    department = Column(String(100), nullable=False)
    course_title = Column(
        String(150),
        nullable=False,
        default="",
        server_default=""
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# ==========================================
# ATTENDANCE MODEL
# ==========================================

class Attendance(Base):
    __tablename__ = "attendance"

    __table_args__ = (
        UniqueConstraint(
            "student_id",
            "attendance_date",
            name="unique_student_attendance_per_day"
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    student_id = Column(
        Integer,
        ForeignKey("students.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    attendance_date = Column(Date, nullable=False, index=True)
    status = Column(String(20), nullable=False, default="Present")
    remarks = Column(String(255), nullable=True)
    check_in_time = Column(DateTime(timezone=True), nullable=True)
    check_out_time = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# ==========================================
# ADMIN MODEL
# ==========================================

class Admin(Base):
    __tablename__ = "admins"

    id = Column(Integer, primary_key=True, index=True)

    username = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# ==========================================
# STUDENT ENQUIRY MODEL
# ==========================================

class StudentEnquiry(Base):
    __tablename__ = "student_enquiries"

    id = Column(Integer, primary_key=True, index=True)

    full_name = Column(String(120), nullable=False)
    qualification = Column(String(120), nullable=False)
    mobile_number = Column(String(20), nullable=False, index=True)
    email = Column(String(150), nullable=True)
    course_interested = Column(String(150), nullable=False)

    enquiry_date = Column(
        Date,
        nullable=False,
        default=date.today
    )

    remarks = Column(String(500), nullable=True)
    status = Column(
        String(30),
        nullable=False,
        default="Enquiry",
        server_default="Enquiry"
    )

    not_joined_reason = Column(String(255), nullable=True)

    joined_student_id = Column(
        Integer,
        ForeignKey("students.id"),
        unique=True,
        nullable=True
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# ==========================================
# FEE PAYMENT MODEL
# ==========================================

class FeePayment(Base):
    __tablename__ = "fee_payments"

    id = Column(Integer, primary_key=True, index=True)

    receipt_number = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True
    )

    student_id = Column(
        Integer,
        ForeignKey("students.id"),
        nullable=False,
        index=True
    )

    invoice_id = Column(
        Integer,
        ForeignKey("fee_invoices.id"),
        nullable=True,
        index=True
    )
    # Preserve the details as they appeared on the receipt.
    student_roll_number = Column(String(30), nullable=False)
    student_name = Column(String(120), nullable=False)

    payment_date = Column(Date, nullable=False, index=True)

    amount = Column(
        Numeric(12, 2),
        nullable=False
    )

    payment_mode = Column(String(50), nullable=False)
    fee_head = Column(String(120), nullable=False)

    remarks = Column(String(500), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

# ==========================================
# FEE INVOICE MODEL
# ==========================================

class FeeInvoice(Base):
    __tablename__ = "fee_invoices"

    id = Column(Integer, primary_key=True, index=True)

    invoice_number = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True
    )

    student_id = Column(
        Integer,
        ForeignKey("students.id"),
        nullable=False,
        index=True
    )

    student_roll_number = Column(String(30), nullable=False)
    student_name = Column(String(120), nullable=False)
    course_title = Column(String(150), nullable=False)

    student_mobile = Column(String(20), nullable=True)
    student_address = Column(String(500), nullable=True)

    invoice_date = Column(Date, nullable=False)

    total_fee = Column(Numeric(12, 2), nullable=False)
    discount = Column(Numeric(12, 2), nullable=False, default=0)
    total_amount = Column(Numeric(12, 2), nullable=False)

    remarks = Column(String(500), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

# ==========================================
# EXPENSE MODEL
# ==========================================

class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)

    voucher_number = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True
    )

    expense_date = Column(Date, nullable=False, index=True)

    category = Column(String(120), nullable=False)
    description = Column(String(500), nullable=False)

    amount = Column(
        Numeric(12, 2),
        nullable=False
    )

    paid_to = Column(String(150), nullable=True)
    payment_method = Column(String(50), nullable=False)

    remarks = Column(String(500), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
