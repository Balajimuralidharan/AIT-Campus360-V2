
from datetime import date, datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from decimal import Decimal
from io import BytesIO
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    Image,
)

from ..database import get_db
from .. import models
from ..security import get_current_admin


router = APIRouter(
    prefix="/api/billing",
    tags=["Billing and Invoices"],
    dependencies=[Depends(get_current_admin)]
)


CENTRE = {
    "name": "ACHARIYA INFOTECH",
    "subtitle": "COMPUTER TRAINING CENTRE",
    "udyam": "UDYAM-TN-22-0098796",
    "address": "No. 301, 86/2, First Floor, Dr. Moorthy Road, Kumbakonam - 612 001",
    "phone": "0435-2426222 | Cell: 9092457722",
    "email": "contact@acharyiainfotech.in",
    "website": "www.acharyiainfotech.in",
}


class InvoiceCreate(BaseModel):
    student_id: int
    course_title: str = Field(min_length=2, max_length=150)
    student_mobile: str | None = Field(default=None, max_length=20)
    student_address: str | None = Field(default=None, max_length=500)
    total_fee: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    discount: Decimal = Field(
        default=Decimal("0.00"),
        ge=0,
        max_digits=12,
        decimal_places=2
    )
    invoice_date: date | None = None
    remarks: str | None = Field(default=None, max_length=500)


class PaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_mode: str = Field(min_length=2, max_length=50)
    payment_date: date | None = None
    transaction_reference: str | None = Field(default=None, max_length=120)
    remarks: str | None = Field(default=None, max_length=500)


def money(value):
    return Decimal(str(value or "0")).quantize(Decimal("0.01"))


def invoice_paid(db: Session, invoice):
    return money(
        db.query(
            func.coalesce(func.sum(models.FeePayment.amount), 0)
        )
        .filter(models.FeePayment.invoice_id == invoice.id)
        .scalar()
    )


def invoice_dict(db, invoice):
    paid = invoice_paid(db, invoice)

    return {
        "id": invoice.id,
        "invoice_number": invoice.invoice_number,
        "student_id": invoice.student_id,
        "student_roll_number": invoice.student_roll_number,
        "student_name": invoice.student_name,
        "course_title": invoice.course_title,
        "student_mobile": invoice.student_mobile,
        "student_address": invoice.student_address,
        "invoice_date": invoice.invoice_date.isoformat(),
        "total_fee": str(invoice.total_fee),
        "discount": str(invoice.discount),
        "total_amount": str(invoice.total_amount),
        "amount_paid": str(paid),
        "balance_due": str(
            max(
                money(invoice.total_amount) - paid,
                Decimal("0.00")
            )
        ),
        "remarks": invoice.remarks,
    }


def make_pdf(
    kind,
    invoice,
    payment=None,
    paid_total=Decimal("0.00")
):
    buffer = BytesIO()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=12 * mm,
        bottomMargin=16 * mm
    )

    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="Brand",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=19,
            leading=22,
            textColor=colors.HexColor("#183B70"),
            alignment=TA_CENTER,
            spaceAfter=2
        )
    )

    styles.add(
        ParagraphStyle(
            name="SubBrand",
            parent=styles["Normal"],
            fontSize=9,
            leading=12,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#46566F")
        )
    )

    styles.add(
        ParagraphStyle(
            name="DocTitle",
            parent=styles["Heading1"],
            fontSize=15,
            leading=18,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#183B70"),
            spaceBefore=16,
            spaceAfter=14
        )
    )

    # -------------------------------------------------
    # AIT LOGO AND PDF HEADER
    # -------------------------------------------------

    assets_dir = Path(__file__).resolve().parent / "billing_assets"

    logo_path = assets_dir / "ait_circular_logo.jpg"
    seal_signature_path = assets_dir / "ait_seal_signature.png"

    if not logo_path.exists():
        raise FileNotFoundError(
            f"AIT circular logo not found: {logo_path}"
        )

    story = [
        Image(
            str(logo_path),
            width=30 * mm,
            height=30 * mm,
            hAlign="CENTER",
            kind="proportional"
        ),

        Spacer(1, 2 * mm),

        Paragraph(CENTRE["name"], styles["Brand"]),

        Paragraph(CENTRE["subtitle"], styles["SubBrand"]),

        Paragraph(CENTRE["address"], styles["SubBrand"]),

        Paragraph(
            f'{CENTRE["phone"]} &nbsp; | &nbsp; {CENTRE["email"]}',
            styles["SubBrand"]
        ),

        Paragraph(
            f'{CENTRE["website"]} &nbsp; | &nbsp; {CENTRE["udyam"]}',
            styles["SubBrand"]
        ),

        Spacer(1, 5 * mm),

        Table(
            [[""]],
            colWidths=[174 * mm],
            rowHeights=[1.2 * mm],
            style=TableStyle([
                (
                    "BACKGROUND",
                    (0, 0),
                    (-1, -1),
                    colors.HexColor("#D6A84F")
                )
            ])
        ),

        Paragraph(
            "FEE INVOICE" if kind == "invoice" else "PAYMENT RECEIPT",
            styles["DocTitle"]
        ),
    ]

    # -------------------------------------------------
    # STUDENT AND DOCUMENT DETAILS
    # -------------------------------------------------

    meta = [
        [
            "Document No.",
            invoice.invoice_number if kind == "invoice"
            else payment.receipt_number,

            "Date",
            invoice.invoice_date.strftime("%d-%m-%Y")
            if kind == "invoice"
            else payment.payment_date.strftime("%d-%m-%Y")
        ],

        [
            "Student Name",
            invoice.student_name,
            "Roll Number",
            invoice.student_roll_number
        ],

        [
            "Course",
            invoice.course_title,
            "Mobile",
            invoice.student_mobile or "—"
        ],

        [
            "Address",
            invoice.student_address or "—",
            "",
            ""
        ],
    ]

    meta_table = Table(
        meta,
        colWidths=[
            27 * mm,
            65 * mm,
            27 * mm,
            55 * mm
        ]
    )

    meta_table.setStyle(
        TableStyle([
            (
                "BACKGROUND",
                (0, 0),
                (-1, -1),
                colors.HexColor("#F4F7FB")
            ),
            (
                "TEXTCOLOR",
                (0, 0),
                (0, -1),
                colors.HexColor("#334155")
            ),
            (
                "TEXTCOLOR",
                (2, 0),
                (2, -1),
                colors.HexColor("#334155")
            ),
            (
                "FONTNAME",
                (0, 0),
                (0, -1),
                "Helvetica-Bold"
            ),
            (
                "FONTNAME",
                (2, 0),
                (2, -1),
                "Helvetica-Bold"
            ),
            (
                "FONTSIZE",
                (0, 0),
                (-1, -1),
                8.5
            ),
            (
                "GRID",
                (0, 0),
                (-1, -1),
                0.4,
                colors.HexColor("#D9E1EC")
            ),
            (
                "VALIGN",
                (0, 0),
                (-1, -1),
                "TOP"
            ),
            (
                "TOPPADDING",
                (0, 0),
                (-1, -1),
                5
            ),
            (
                "BOTTOMPADDING",
                (0, 0),
                (-1, -1),
                5
            ),
            (
                "SPAN",
                (1, 3),
                (3, 3)
            ),
        ])
    )

    story += [
        meta_table,
        Spacer(1, 5 * mm)
    ]

    # -------------------------------------------------
    # INVOICE OR PAYMENT RECEIPT TABLE
    # -------------------------------------------------

    if kind == "invoice":

        rows = [
            ["Description", "Amount (INR)"],

            [
                f"Course fee - {invoice.course_title}",
                f"{money(invoice.total_fee):,.2f}"
            ],

            [
                "Discount",
                f"- {money(invoice.discount):,.2f}"
            ],

            [
                "Total payable",
                f"{money(invoice.total_amount):,.2f}"
            ],

            [
                "Amount received",
                f"{paid_total:,.2f}"
            ],

            [
                "Balance due",
                f"{max(money(invoice.total_amount) - paid_total, Decimal('0.00')):,.2f}"
            ],
        ]

    else:

        rows = [
            ["Payment details", "Value"],

            [
                "Amount received",
                f"INR {money(payment.amount):,.2f}"
            ],

            [
                "Payment mode",
                payment.payment_mode
            ],

            [
                "Transaction reference",
                payment.remarks or "—"
            ],

            [
                "Invoice total",
                f"INR {money(invoice.total_amount):,.2f}"
            ],

            [
                "Total received to date",
                f"INR {paid_total:,.2f}"
            ],

            [
                "Balance remaining",
                f"INR {max(money(invoice.total_amount) - paid_total, Decimal('0.00')):,.2f}"
            ],
        ]

    table = Table(
        rows,
        colWidths=[115 * mm, 59 * mm],
        repeatRows=1
    )

    table.setStyle(
        TableStyle([
            (
                "BACKGROUND",
                (0, 0),
                (-1, 0),
                colors.HexColor("#183B70")
            ),
            (
                "TEXTCOLOR",
                (0, 0),
                (-1, 0),
                colors.white
            ),
            (
                "FONTNAME",
                (0, 0),
                (-1, 0),
                "Helvetica-Bold"
            ),
            (
                "FONTNAME",
                (0, 1),
                (-1, -1),
                "Helvetica"
            ),
            (
                "FONTSIZE",
                (0, 0),
                (-1, -1),
                9
            ),
            (
                "ALIGN",
                (1, 1),
                (1, -1),
                "RIGHT"
            ),
            (
                "GRID",
                (0, 0),
                (-1, -1),
                0.45,
                colors.HexColor("#D9E1EC")
            ),
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -1),
                [
                    colors.white,
                    colors.HexColor("#F7F9FC")
                ]
            ),
            (
                "TOPPADDING",
                (0, 0),
                (-1, -1),
                6
            ),
            (
                "BOTTOMPADDING",
                (0, 0),
                (-1, -1),
                6
            ),
        ])
    )

    story += [
        table,
        Spacer(1, 8 * mm)
    ]

    # -------------------------------------------------
    # PAYMENT MESSAGE
    # -------------------------------------------------

    if kind == "invoice":

        story.append(
            Paragraph(
                "Amount is payable to Achariya Infotech. "
                "Please retain this invoice for your records.",
                styles["BodyText"]
            )
        )

    else:

        story.append(
            Paragraph(
                "Received with thanks. This receipt confirms "
                "the payment recorded by the institute.",
                styles["BodyText"]
            )
        )

    if invoice.remarks:

        story += [
            Spacer(1, 3 * mm),

            Paragraph(
                f"Remarks: {invoice.remarks}",
                styles["BodyText"]
            )
        ]

    # -------------------------------------------------
    # ORIGINAL INSTITUTE SEAL AND SIGNATURE
    # -------------------------------------------------

    story += [
        Spacer(1, 4 * mm)
    ]

    if seal_signature_path.exists():

        story.append(
            Image(
                str(seal_signature_path),
                width=82 * mm,
                height=37.4 * mm,
                hAlign="CENTER",
                kind="proportional"
            )
        )

    story += [

        Spacer(1, 2 * mm),

        Paragraph(
            "For ACHARIYA INFOTECH",
            ParagraphStyle(
                "authorized_mark",
                parent=styles["Normal"],
                alignment=TA_CENTER,
                textColor=colors.HexColor("#183B70"),
                fontName="Helvetica-Bold",
                fontSize=9
            )
        ),

        Spacer(1, 2 * mm),

        Paragraph(
            "PDF generated on: "
            + datetime.now(
                ZoneInfo("Asia/Kolkata")
            ).strftime("%d-%m-%Y %I:%M:%S %p IST"),

            ParagraphStyle(
                "generated_time",
                parent=styles["Normal"],
                alignment=TA_CENTER,
                textColor=colors.HexColor("#64748B"),
                fontSize=8
            )
        ),

        Spacer(1, 4 * mm),

        Paragraph(
            "Thank you for choosing Achariya Infotech!",
            ParagraphStyle(
                "thanks",
                parent=styles["Normal"],
                alignment=TA_CENTER,
                textColor=colors.HexColor("#183B70"),
                fontName="Helvetica-Bold"
            )
        ),
    ]

    doc.build(story)

    buffer.seek(0)

    return buffer


# -----------------------------------------------------
# LIST INVOICES
# -----------------------------------------------------

@router.get("/invoices")
def list_invoices(
    db: Session = Depends(get_db)
):

    rows = (
        db.query(models.FeeInvoice)
        .order_by(models.FeeInvoice.id.desc())
        .limit(300)
        .all()
    )

    return [
        invoice_dict(db, row)
        for row in rows
    ]


# -----------------------------------------------------
# CREATE INVOICE
# -----------------------------------------------------

@router.post("/invoices", status_code=201)
def create_invoice(
    payload: InvoiceCreate,
    db: Session = Depends(get_db)
):

    student = db.get(
        models.Student,
        payload.student_id
    )

    if not student:

        raise HTTPException(
            404,
            "Student not found."
        )

    total_fee = money(payload.total_fee)
    discount = money(payload.discount)

    if discount > total_fee:

        raise HTTPException(
            400,
            "Discount cannot exceed the course fee."
        )

    invoice_number = (
        f"AIT-INV-{date.today():%Y%m%d}-"
        f"{uuid4().hex[:6].upper()}"
    )

    invoice = models.FeeInvoice(
        invoice_number=invoice_number,
        student_id=student.id,
        student_roll_number=student.roll_number,
        student_name=student.full_name,
        course_title=payload.course_title.strip(),
        student_mobile=(
            payload.student_mobile or ""
        ).strip() or None,
        student_address=(
            payload.student_address or ""
        ).strip() or None,
        invoice_date=payload.invoice_date or date.today(),
        total_fee=total_fee,
        discount=discount,
        total_amount=total_fee - discount,
        remarks=(
            payload.remarks or ""
        ).strip() or None,
    )

    db.add(invoice)
    db.commit()
    db.refresh(invoice)

    return invoice_dict(db, invoice)


# -----------------------------------------------------
# GET SINGLE INVOICE
# -----------------------------------------------------

@router.get("/invoices/{invoice_id}")
def get_invoice(
    invoice_id: int,
    db: Session = Depends(get_db)
):

    invoice = db.get(
        models.FeeInvoice,
        invoice_id
    )

    if not invoice:

        raise HTTPException(
            404,
            "Invoice not found."
        )

    return invoice_dict(db, invoice)


# -----------------------------------------------------
# DOWNLOAD INVOICE PDF
# -----------------------------------------------------

@router.get("/invoices/{invoice_id}/pdf")
def invoice_pdf(
    invoice_id: int,
    db: Session = Depends(get_db)
):

    invoice = db.get(
        models.FeeInvoice,
        invoice_id
    )

    if not invoice:

        raise HTTPException(
            404,
            "Invoice not found."
        )

    pdf = make_pdf(
        "invoice",
        invoice,
        paid_total=invoice_paid(db, invoice)
    )

    return StreamingResponse(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition":
            f'attachment; filename="{invoice.invoice_number}.pdf"'
        }
    )


# -----------------------------------------------------
# ADD PAYMENT TO INVOICE
# -----------------------------------------------------

@router.post(
    "/invoices/{invoice_id}/payments",
    status_code=201
)
def add_payment(
    invoice_id: int,
    payload: PaymentCreate,
    db: Session = Depends(get_db)
):

    invoice = db.get(
        models.FeeInvoice,
        invoice_id
    )

    if not invoice:

        raise HTTPException(
            404,
            "Invoice not found."
        )

    already_paid = invoice_paid(
        db,
        invoice
    )

    balance = (
        money(invoice.total_amount)
        - already_paid
    )

    amount = money(payload.amount)

    if amount > balance:

        raise HTTPException(
            400,
            f"Payment exceeds the outstanding balance of INR {balance:,.2f}."
        )

    receipt_number = (
        f"AIT-RCPT-{date.today():%Y%m%d}-"
        f"{uuid4().hex[:6].upper()}"
    )

    payment = models.FeePayment(
        receipt_number=receipt_number,
        invoice_id=invoice.id,
        student_id=invoice.student_id,
        student_roll_number=invoice.student_roll_number,
        student_name=invoice.student_name,
        payment_date=payload.payment_date or date.today(),
        amount=amount,
        payment_mode=payload.payment_mode.strip(),
        fee_head=invoice.course_title,
        remarks=(
            "Invoice " + invoice.invoice_number
            + (
                f" | Ref: {payload.transaction_reference.strip()}"
                if payload.transaction_reference
                else ""
            )
            + (
                f" | {payload.remarks.strip()}"
                if payload.remarks
                else ""
            )
        ),
    )

    db.add(payment)
    db.commit()
    db.refresh(payment)

    return {
        "id": payment.id,
        "receipt_number": payment.receipt_number,
        "invoice_id": invoice.id,
        "amount": str(money(payment.amount)),
        "payment_date": payment.payment_date.isoformat(),
        "payment_mode": payment.payment_mode,
        "balance_due": str(
            max(
                money(invoice.total_amount)
                - invoice_paid(db, invoice),
                Decimal("0.00")
            )
        )
    }


# -----------------------------------------------------
# LIST PAYMENTS FOR INVOICE
# -----------------------------------------------------

@router.get("/invoices/{invoice_id}/payments")
def list_invoice_payments(
    invoice_id: int,
    db: Session = Depends(get_db)
):

    invoice = db.get(
        models.FeeInvoice,
        invoice_id
    )

    if not invoice:

        raise HTTPException(
            404,
            "Invoice not found."
        )

    rows = (
        db.query(models.FeePayment)
        .filter(
            models.FeePayment.invoice_id == invoice_id
        )
        .order_by(
            models.FeePayment.payment_date.desc(),
            models.FeePayment.id.desc()
        )
        .all()
    )

    return [
        {
            "id": p.id,
            "receipt_number": p.receipt_number,
            "payment_date": p.payment_date.isoformat(),
            "amount": str(money(p.amount)),
            "payment_mode": p.payment_mode,
            "remarks": p.remarks
        }
        for p in rows
    ]


# -----------------------------------------------------
# DOWNLOAD PAYMENT RECEIPT PDF
# -----------------------------------------------------

@router.get("/payments/{payment_id}/receipt.pdf")
def payment_receipt_pdf(
    payment_id: int,
    db: Session = Depends(get_db)
):

    payment = db.get(
        models.FeePayment,
        payment_id
    )

    if not payment or not payment.invoice_id:

        raise HTTPException(
            404,
            "Billing payment not found."
        )

    invoice = db.get(
        models.FeeInvoice,
        payment.invoice_id
    )

    if not invoice:

        raise HTTPException(
            404,
            "Related invoice not found."
        )

    pdf = make_pdf(
        "receipt",
        invoice,
        payment=payment,
        paid_total=invoice_paid(db, invoice)
    )

    return StreamingResponse(
        pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition":
            f'attachment; filename="{payment.receipt_number}.pdf"'
        }
    )
