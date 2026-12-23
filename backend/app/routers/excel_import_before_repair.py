import io
import json
import re
from pathlib import Path
from typing import Any
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

import openpyxl
import xlrd

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Admin,
    Student,
    StudentEnquiry,
    Attendance,
    FeePayment,
    Expense
)
from app.security import get_current_admin
from app.services.excel_intelligence import detect_category, suggest_column_mapping


router = APIRouter(prefix="/api/excel", tags=["Excel Data Management"])

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_SHEETS = 30
MAX_COLUMNS = 100
MAX_ROWS = 10000
PREVIEW_ROWS = 10
MAX_ERROR_DETAILS = 500


CATEGORY_ALLOWED_FIELDS = {
    "students": {
        "roll_number", "full_name", "email", "department", "course_title"
    },
    "enquiries": {
        "full_name", "mobile_number", "email", "qualification",
        "interested_course", "enquiry_date", "follow_up_status"
    },
    "attendance": {
        "roll_number", "full_name", "attendance_date", "status",
        "check_in_time", "check_out_time", "remarks"
    },
    "fee_payments": {
        "receipt_number", "roll_number", "student_name", "payment_date",
        "amount", "payment_mode", "fee_head"
    },
    "expenses": {
        "voucher_number", "expense_date", "category", "description",
        "amount", "paid_to", "payment_method"
    }
}

# These are the fields required by the current database model, not merely
# fields that happen to be present in a particular spreadsheet.
CATEGORY_REQUIRED_FIELDS = {
    "students": {
        "roll_number", "full_name", "email", "department", "course_title"
    },
    "enquiries": {
        "full_name", "mobile_number"
    },
    "attendance": {
        "roll_number", "attendance_date", "status"
    },
    "fee_payments": {
        "receipt_number", "roll_number", "payment_date", "amount"
    },
    "expenses": {
        "voucher_number", "expense_date", "category", "amount"
    }
}


# ============================================================
# COMMON VALUE / WORKSHEET HELPERS
# ============================================================

def clean_value(value: Any):
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def has_content(value):
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    return True


def trim_empty_columns(rows):
    last_used_column = 0
    for row in rows:
        for index, value in enumerate(row):
            if has_content(value):
                last_used_column = max(last_used_column, index + 1)
    if last_used_column == 0:
        return []
    return [list(row[:last_used_column]) for row in rows]


def find_header_row(rows):
    for index, row in enumerate(rows[:10]):
        if any(has_content(value) for value in row):
            return index, row
    return None, None


def clean_headers(header_row):
    headers = []
    seen = {}
    for index, value in enumerate(header_row):
        name = str(value).strip() if value is not None else ""
        if not name:
            name = f"Column_{index + 1}"
        key = name.casefold()
        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            name = f"{name}_{seen[key]}"
        headers.append(name)
    return headers


def build_preview(rows, header_index, headers):
    preview = []
    start = header_index + 1
    for row in rows[start:start + PREVIEW_ROWS]:
        values = list(row[:len(headers)])
        values += [None] * (len(headers) - len(values))
        if not any(has_content(value) for value in values):
            continue
        preview.append({
            headers[index]: clean_value(value)
            for index, value in enumerate(values)
        })
    return preview


def validate_mapping(category, mapping, headers, sheet_name):
    if category not in CATEGORY_ALLOWED_FIELDS:
        raise HTTPException(status_code=400, detail=f"Unsupported category: {category}")
    if not isinstance(mapping, dict):
        raise HTTPException(status_code=400, detail=f"Invalid mapping for worksheet: {sheet_name}")

    invalid_fields = [
        field for field in mapping
        if not isinstance(field, str) or field not in CATEGORY_ALLOWED_FIELDS[category]
    ]
    if invalid_fields:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Invalid database fields.",
                "worksheet": sheet_name,
                "invalid_fields": invalid_fields
            }
        )

    invalid_columns = [
        column for column in mapping.values()
        if not isinstance(column, str) or column not in headers
    ]
    if invalid_columns:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Invalid Excel columns.",
                "worksheet": sheet_name,
                "invalid_columns": invalid_columns
            }
        )

    selected_columns = list(mapping.values())
    if len(selected_columns) != len(set(selected_columns)):
        raise HTTPException(
            status_code=400,
            detail={
                "message": "An Excel column cannot be mapped to multiple fields.",
                "worksheet": sheet_name
            }
        )

    missing = CATEGORY_REQUIRED_FIELDS[category] - set(mapping.keys())
    if missing:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Required mappings are missing.",
                "worksheet": sheet_name,
                "missing_required_fields": sorted(missing)
            }
        )
    return True


def parse_confirmation_json(confirmation_json):
    try:
        confirmation = json.loads(confirmation_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid confirmation JSON.")

    if not isinstance(confirmation, dict):
        raise HTTPException(status_code=400, detail="Confirmation must be a JSON object.")

    worksheet_configs = confirmation.get("worksheets")
    if not isinstance(worksheet_configs, list) or not worksheet_configs:
        raise HTTPException(status_code=400, detail="A non-empty worksheets list is required.")

    config_by_name = {}
    for config in worksheet_configs:
        if not isinstance(config, dict):
            raise HTTPException(status_code=400, detail="Invalid worksheet configuration.")

        sheet_name = config.get("sheet_name")
        category = config.get("category")
        mapping = config.get("mapping")

        if not isinstance(sheet_name, str) or not sheet_name.strip():
            raise HTTPException(status_code=400, detail="Every worksheet needs a valid sheet_name.")
        if sheet_name in config_by_name:
            raise HTTPException(status_code=400, detail=f"Duplicate worksheet configuration: {sheet_name}")
        if not isinstance(category, str) or category not in CATEGORY_ALLOWED_FIELDS:
            raise HTTPException(status_code=400, detail=f"Unsupported category: {category}")
        if not isinstance(mapping, dict):
            raise HTTPException(status_code=400, detail=f"Invalid mapping for worksheet: {sheet_name}")

        config_by_name[sheet_name] = {"category": category, "mapping": mapping}

    return config_by_name


# ============================================================
# XLSX / XLS READERS
# ============================================================

def preview_xlsx(file_bytes):
    workbook = openpyxl.load_workbook(
        io.BytesIO(file_bytes), read_only=True, data_only=True
    )
    results = []
    try:
        if len(workbook.sheetnames) > MAX_SHEETS:
            raise HTTPException(status_code=400, detail=f"Maximum {MAX_SHEETS} worksheets are allowed.")

        for worksheet in workbook.worksheets:
            if worksheet.max_row and worksheet.max_row > MAX_ROWS:
                raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.title}' exceeds the {MAX_ROWS} row limit.")
            if worksheet.max_column and worksheet.max_column > MAX_COLUMNS:
                raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.title}' exceeds the {MAX_COLUMNS} column limit.")

            rows = [
                list(row)
                for row in worksheet.iter_rows(
                    max_row=MAX_ROWS, max_col=MAX_COLUMNS, values_only=True
                )
            ]
            rows = trim_empty_columns(rows)
            header_index, header_row = find_header_row(rows)

            if header_row is None:
                results.append({
                    "sheet_name": worksheet.title, "status": "empty",
                    "total_columns": 0, "headers": [], "preview": [],
                    "message": "No data found."
                })
                continue

            headers = clean_headers(header_row)
            results.append({
                "sheet_name": worksheet.title,
                "status": "success",
                "header_row": header_index + 1,
                "total_columns": len(headers),
                "headers": headers,
                "preview": build_preview(rows, header_index, headers)
            })
    finally:
        workbook.close()
    return results


def _xls_rows(worksheet, datemode):
    rows = []
    for row_index in range(worksheet.nrows):
        row = []
        for col_index in range(worksheet.ncols):
            cell = worksheet.cell(row_index, col_index)
            value = cell.value
            if cell.ctype == xlrd.XL_CELL_DATE:
                value = xlrd.xldate_as_datetime(value, datemode)
            elif cell.ctype == xlrd.XL_CELL_EMPTY:
                value = None
            elif cell.ctype == xlrd.XL_CELL_BOOLEAN:
                value = bool(value)
            row.append(value)
        rows.append(row)
    return rows


def preview_xls(file_bytes):
    workbook = xlrd.open_workbook(file_contents=file_bytes, on_demand=True)
    results = []
    try:
        if workbook.nsheets > MAX_SHEETS:
            raise HTTPException(status_code=400, detail=f"Maximum {MAX_SHEETS} worksheets are allowed.")
        for worksheet in workbook.sheets():
            if worksheet.nrows > MAX_ROWS:
                raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.name}' exceeds the {MAX_ROWS} row limit.")
            if worksheet.ncols > MAX_COLUMNS:
                raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.name}' exceeds the {MAX_COLUMNS} column limit.")

            rows = trim_empty_columns(_xls_rows(worksheet, workbook.datemode))
            header_index, header_row = find_header_row(rows)
            if header_row is None:
                results.append({
                    "sheet_name": worksheet.name, "status": "empty",
                    "total_columns": 0, "headers": [], "preview": [],
                    "message": "No data found."
                })
                continue

            headers = clean_headers(header_row)
            results.append({
                "sheet_name": worksheet.name,
                "status": "success",
                "header_row": header_index + 1,
                "total_columns": len(headers),
                "headers": headers,
                "preview": build_preview(rows, header_index, headers)
            })
    finally:
        workbook.release_resources()
    return results


async def read_excel_upload(file: UploadFile):
    filename = Path(file.filename or "").name
    extension = Path(filename).suffix.lower()
    if extension not in {".xlsx", ".xls"}:
        raise HTTPException(status_code=400, detail="Only .xlsx and .xls Excel files are supported.")

    file_bytes = await file.read(MAX_FILE_SIZE + 1)
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File exceeds the maximum upload size of 10 MB.")
    return filename, extension, file_bytes


def get_excel_sheets(extension, file_bytes):
    return preview_xlsx(file_bytes) if extension == ".xlsx" else preview_xls(file_bytes)


def build_full_sheet_records(sheet_name, rows):
    rows = trim_empty_columns(rows)
    header_index, header_row = find_header_row(rows)
    if header_row is None:
        return {"sheet_name": sheet_name, "status": "empty", "headers": [], "records": []}

    headers = clean_headers(header_row)
    records = []
    for row_index in range(header_index + 1, len(rows)):
        row = list(rows[row_index][:len(headers)])
        row += [None] * (len(headers) - len(row))
        if not any(has_content(value) for value in row):
            continue
        records.append({
            "excel_row_number": row_index + 1,
            "values": {
                headers[index]: clean_value(value)
                for index, value in enumerate(row)
            }
        })
    return {
        "sheet_name": sheet_name,
        "status": "success",
        "header_row": header_index + 1,
        "headers": headers,
        "records": records
    }


def read_full_workbook(extension, file_bytes):
    results = []
    if extension == ".xlsx":
        workbook = openpyxl.load_workbook(
            io.BytesIO(file_bytes), read_only=True, data_only=True
        )
        try:
            if len(workbook.sheetnames) > MAX_SHEETS:
                raise HTTPException(status_code=400, detail=f"Maximum {MAX_SHEETS} worksheets are allowed.")
            for worksheet in workbook.worksheets:
                if worksheet.max_row and worksheet.max_row > MAX_ROWS:
                    raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.title}' exceeds the {MAX_ROWS} row limit.")
                if worksheet.max_column and worksheet.max_column > MAX_COLUMNS:
                    raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.title}' exceeds the {MAX_COLUMNS} column limit.")
                rows = [
                    list(row)
                    for row in worksheet.iter_rows(
                        max_row=MAX_ROWS, max_col=MAX_COLUMNS, values_only=True
                    )
                ]
                results.append(build_full_sheet_records(worksheet.title, rows))
        finally:
            workbook.close()
    else:
        workbook = xlrd.open_workbook(file_contents=file_bytes, on_demand=True)
        try:
            if workbook.nsheets > MAX_SHEETS:
                raise HTTPException(status_code=400, detail=f"Maximum {MAX_SHEETS} worksheets are allowed.")
            for worksheet in workbook.sheets():
                if worksheet.nrows > MAX_ROWS:
                    raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.name}' exceeds the {MAX_ROWS} row limit.")
                if worksheet.ncols > MAX_COLUMNS:
                    raise HTTPException(status_code=400, detail=f"Worksheet '{worksheet.name}' exceeds the {MAX_COLUMNS} column limit.")
                rows = trim_empty_columns(_xls_rows(worksheet, workbook.datemode))
                results.append(build_full_sheet_records(worksheet.name, rows))
        finally:
            workbook.release_resources()
    return results


# ============================================================
# NORMALIZATION / VALIDATION
# ============================================================

def normalize_identifier(value):
    return "" if value is None else str(value).strip().casefold()


def normalize_mobile(value):
    return "" if value is None else re.sub(r"\D", "", str(value))


def parse_import_date(value):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not isinstance(value, str) or not value.strip():
        return None

    value = value.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(value).date()
    except ValueError:
        return None


def validate_amount(value):
    try:
        amount = Decimal(str(value).strip())
        return amount.is_finite() and amount > 0
    except (InvalidOperation, ValueError, TypeError):
        return False


def validate_import_record(category, record):
    errors = []
    for field in CATEGORY_REQUIRED_FIELDS[category]:
        if not has_content(record.get(field)):
            errors.append(f"Required field '{field}' is empty.")

    email = record.get("email")
    if has_content(email) and not re.fullmatch(
        r"[^@\s]+@[^@\s]+\.[^@\s]+", str(email).strip()
    ):
        errors.append("Invalid email address.")

    if category == "enquiries" and has_content(record.get("mobile_number")):
        mobile = normalize_mobile(record.get("mobile_number"))
        if not 7 <= len(mobile) <= 15:
            errors.append("Mobile number must contain 7 to 15 digits.")

    date_fields = {
        "enquiries": ["enquiry_date"],
        "attendance": ["attendance_date"],
        "fee_payments": ["payment_date"],
        "expenses": ["expense_date"]
    }
    for field in date_fields.get(category, []):
        value = record.get(field)
        if has_content(value) and parse_import_date(value) is None:
            errors.append(f"Invalid date in '{field}'.")

    if category == "attendance" and has_content(record.get("status")):
        if str(record["status"]).strip().casefold() not in {"present", "absent", "late"}:
            errors.append("Attendance status must be Present, Absent or Late.")

    if category in {"fee_payments", "expenses"} and has_content(record.get("amount")):
        if not validate_amount(record.get("amount")):
            errors.append("Amount must be a valid number greater than zero.")

    return errors


def get_duplicate_key(category, record):
    if category == "students":
        return normalize_identifier(record.get("roll_number")) or None
    if category == "enquiries":
        return normalize_mobile(record.get("mobile_number")) or None
    if category == "attendance":
        roll = normalize_identifier(record.get("roll_number"))
        attendance_date = parse_import_date(record.get("attendance_date"))
        return (roll, attendance_date.isoformat()) if roll and attendance_date else None
    if category == "fee_payments":
        return normalize_identifier(record.get("receipt_number")) or None
    if category == "expenses":
        return normalize_identifier(record.get("voucher_number")) or None
    return None


def get_confirmed_sheets(sheets, config_by_name):
    successful = {
        sheet["sheet_name"]: sheet
        for sheet in sheets
        if sheet.get("status") == "success"
    }
    missing = set(successful) - set(config_by_name)
    unknown = set(config_by_name) - set(successful)
    if missing or unknown:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Worksheet confirmation does not match the uploaded workbook.",
                "missing_worksheets": sorted(missing),
                "unknown_worksheets": sorted(unknown)
            }
        )
    return successful


def normalize_sheet_record(source_record, mapping):
    values = source_record["values"]
    return {target: values.get(source) for target, source in mapping.items()}


# ============================================================
# API 1: PREVIEW
# ============================================================

@router.post("/preview")
async def preview_excel(
    file: UploadFile = File(...),
    current_admin: Admin = Depends(get_current_admin)
):
    try:
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = get_excel_sheets(extension, file_bytes)
        return {
            "message": "Excel file preview generated successfully.",
            "filename": filename,
            "file_size_bytes": len(file_bytes),
            "worksheet_count": len(sheets),
            "worksheets": sheets,
            "database_saved": False
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Unable to read this Excel file. Check that it is valid and not password-protected."
        )
    finally:
        await file.close()


# ============================================================
# API 2: INTELLIGENCE ANALYSIS
# ============================================================

@router.post("/analyze")
async def analyze_excel(
    file: UploadFile = File(...),
    current_admin: Admin = Depends(get_current_admin)
):
    try:
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = get_excel_sheets(extension, file_bytes)
        analysis_results = []

        for sheet in sheets:
            sheet_name = sheet.get("sheet_name", "")
            headers = sheet.get("headers", [])

            if sheet.get("status") != "success":
                analysis_results.append({
                    "sheet_name": sheet_name,
                    "status": "empty",
                    "category": "unknown",
                    "confidence": 0,
                    "mapping": {},
                    "unmapped_headers": headers,
                    "message": "No usable data found."
                })
                continue

            detection = detect_category(sheet_name, headers)
            category = detection.get("category", "unknown")
            mapping_result = suggest_column_mapping(category, headers)

            analysis_results.append({
                "sheet_name": sheet_name,
                "status": "analyzed",
                "category": category,
                "confidence": detection.get("confidence", 0),
                "matched_fields": detection.get("matched_fields", []),
                "suggested_categories": detection.get("suggested_categories", []),
                "mapping": mapping_result.get("mapping", {}),
                "unmapped_headers": mapping_result.get("unmapped_headers", []),
                "headers": headers,
                "preview": sheet.get("preview", []),
                "faculty_confirmation_required": True
            })

        return {
            "message": "Excel intelligence analysis completed.",
            "filename": filename,
            "worksheet_count": len(analysis_results),
            "worksheets": analysis_results,
            "database_saved": False,
            "import_allowed": False
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Unable to analyze this Excel file.")
    finally:
        await file.close()


# ============================================================
# API 3: FACULTY MAPPING CONFIRMATION
# ============================================================

@router.post("/confirm")
async def confirm_excel_mapping(
    file: UploadFile = File(...),
    confirmation_json: str = Form(...),
    current_admin: Admin = Depends(get_current_admin)
):
    try:
        config_by_name = parse_confirmation_json(confirmation_json)
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = get_excel_sheets(extension, file_bytes)
        successful_sheets = get_confirmed_sheets(sheets, config_by_name)

        confirmed_results = []
        for sheet_name, sheet in successful_sheets.items():
            config = config_by_name[sheet_name]
            category = config["category"]
            mapping = config["mapping"]
            validate_mapping(category, mapping, sheet["headers"], sheet_name)

            normalized_preview = [
                {target: original_row.get(source) for target, source in mapping.items()}
                for original_row in sheet.get("preview", [])
            ]

            confirmed_results.append({
                "sheet_name": sheet_name,
                "category": category,
                "mapping": mapping,
                "required_fields": sorted(CATEGORY_REQUIRED_FIELDS[category]),
                "mapped_fields": sorted(mapping.keys()),
                "normalized_preview": normalized_preview,
                "preview_row_count": len(normalized_preview),
                "mapping_valid": True,
                "faculty_confirmed": True
            })

        return {
            "message": "Excel mappings validated successfully.",
            "filename": filename,
            "confirmed_worksheet_count": len(confirmed_results),
            "worksheets": confirmed_results,
            "confirmation_status": "validated",
            "database_saved": False,
            "import_allowed": False,
            "next_step": "Ready for full workbook validation."
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=400, detail="Unable to confirm Excel mappings.")
    finally:
        await file.close()


# ============================================================
# API 4: FULL WORKBOOK VALIDATION (NO DATABASE ACCESS)
# ============================================================

@router.post("/validate")
async def validate_excel_import(
    file: UploadFile = File(...),
    confirmation_json: str = Form(...),
    current_admin: Admin = Depends(get_current_admin)
):
    try:
        config_by_name = parse_confirmation_json(confirmation_json)
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = read_full_workbook(extension, file_bytes)
        successful_sheets = get_confirmed_sheets(sheets, config_by_name)

        worksheet_results = []
        total_rows = total_valid = total_invalid = total_duplicates = 0

        for sheet_name, sheet in successful_sheets.items():
            config = config_by_name[sheet_name]
            category = config["category"]
            mapping = config["mapping"]
            validate_mapping(category, mapping, sheet["headers"], sheet_name)

            seen_keys = {}
            row_errors = []
            valid_count = invalid_count = duplicate_count = 0

            for source_record in sheet["records"]:
                excel_row = source_record["excel_row_number"]
                record = normalize_sheet_record(source_record, mapping)
                errors = validate_import_record(category, record)

                duplicate_key = get_duplicate_key(category, record)
                is_duplicate = False
                if duplicate_key is not None:
                    if duplicate_key in seen_keys:
                        is_duplicate = True
                        errors.append(
                            "Duplicate record inside this worksheet. "
                            f"First occurrence is Excel row {seen_keys[duplicate_key]}."
                        )
                    else:
                        seen_keys[duplicate_key] = excel_row

                if is_duplicate:
                    duplicate_count += 1

                if errors:
                    invalid_count += 1
                    if len(row_errors) < MAX_ERROR_DETAILS:
                        row_errors.append({
                            "excel_row_number": excel_row,
                            "errors": errors,
                            "duplicate": is_duplicate
                        })
                else:
                    valid_count += 1

            row_count = len(sheet["records"])
            total_rows += row_count
            total_valid += valid_count
            total_invalid += invalid_count
            total_duplicates += duplicate_count

            worksheet_results.append({
                "sheet_name": sheet_name,
                "category": category,
                "total_data_rows": row_count,
                "valid_rows": valid_count,
                "invalid_rows": invalid_count,
                "duplicate_rows": duplicate_count,
                "validation_status": "valid" if invalid_count == 0 else "errors_found",
                "error_details_returned": len(row_errors),
                "errors_truncated": invalid_count > MAX_ERROR_DETAILS,
                "row_errors": row_errors
            })

        passed = total_invalid == 0
        return {
            "message": "Full workbook validation completed.",
            "filename": filename,
            "worksheet_count": len(worksheet_results),
            "summary": {
                "total_data_rows": total_rows,
                "valid_rows": total_valid,
                "invalid_rows": total_invalid,
                "duplicate_rows": total_duplicates
            },
            "worksheets": worksheet_results,
            "validation_status": "passed" if passed else "errors_found",
            "database_checked": False,
            "database_saved": False,
            "import_allowed": False,
            "next_step": (
                "Ready for database duplicate checking."
                if passed else
                "Correct the reported errors before database validation."
            )
        }
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Unable to validate the complete Excel workbook."
        )
    finally:
        await file.close()


# ============================================================
# API 5: DATABASE DUPLICATE CHECK (READ-ONLY)
# ============================================================

@router.post("/database-check")
async def check_excel_database(
    file: UploadFile = File(...),
    confirmation_json: str = Form(...),
    current_admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    """
    Compare workbook rows with the current database.
    This endpoint performs SELECT queries only; it never saves changes.
    """

    try:
        config_by_name = parse_confirmation_json(confirmation_json)
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = read_full_workbook(extension, file_bytes)
        successful_sheets = get_confirmed_sheets(sheets, config_by_name)

        # Validate mappings and normalize records first.
        prepared = []
        requested_rolls = set()
        requested_emails = set()
        requested_mobiles = set()
        requested_attendance_dates = set()

        for sheet_name, sheet in successful_sheets.items():
            config = config_by_name[sheet_name]
            category = config["category"]
            mapping = config["mapping"]
            validate_mapping(category, mapping, sheet["headers"], sheet_name)

            normalized_rows = []
            for source_record in sheet["records"]:
                record = normalize_sheet_record(source_record, mapping)
                normalized_rows.append({
                    "excel_row_number": source_record["excel_row_number"],
                    "record": record,
                    "validation_errors": validate_import_record(category, record)
                })

                if category in {"students", "attendance"}:
                    roll = normalize_identifier(record.get("roll_number"))
                    if roll:
                        requested_rolls.add(roll)

                if category == "students":
                    email = normalize_identifier(record.get("email"))
                    if email:
                        requested_emails.add(email)

                if category == "enquiries":
                    mobile = normalize_mobile(record.get("mobile_number"))
                    if mobile:
                        requested_mobiles.add(mobile)

                if category == "attendance":
                    attendance_date = parse_import_date(record.get("attendance_date"))
                    if attendance_date:
                        requested_attendance_dates.add(attendance_date)

            prepared.append({
                "sheet_name": sheet_name,
                "category": category,
                "rows": normalized_rows
            })

        # Query only relevant database rows.
        db_students = []
        if requested_rolls or requested_emails:
            db_students = db.query(Student).all()

        students_by_roll = {}
        students_by_email = {}
        for student in db_students:
            roll = normalize_identifier(student.roll_number)
            email = normalize_identifier(student.email)
            if roll:
                students_by_roll[roll] = student
            if email:
                students_by_email[email] = student

        db_enquiries = []
        if requested_mobiles:
            db_enquiries = db.query(StudentEnquiry).all()

        existing_mobiles = {
            normalize_mobile(enquiry.mobile_number)
            for enquiry in db_enquiries
            if normalize_mobile(enquiry.mobile_number)
        }

        # Check existing attendance for matching existing students/dates.
        existing_attendance_keys = set()
        relevant_student_ids = {
            student.id
            for roll, student in students_by_roll.items()
            if roll in requested_rolls
        }

        if relevant_student_ids and requested_attendance_dates:
            attendance_rows = (
                db.query(Attendance)
                .filter(
                    Attendance.student_id.in_(relevant_student_ids),
                    Attendance.attendance_date.in_(requested_attendance_dates)
                )
                .all()
            )
            existing_attendance_keys = {
                (row.student_id, row.attendance_date)
                for row in attendance_rows
            }

        # Include student rows in this same workbook as potential references
        # for attendance sheets. They are not in the database yet.
        workbook_student_rolls = set()
        for sheet in prepared:
            if sheet["category"] == "students":
                for item in sheet["rows"]:
                    roll = normalize_identifier(item["record"].get("roll_number"))
                    if roll and not item["validation_errors"]:
                        workbook_student_rolls.add(roll)

        worksheet_results = []
        totals = {
            "total_data_rows": 0,
            "new_rows": 0,
            "existing_rows": 0,
            "possible_duplicate_rows": 0,
            "missing_student_rows": 0,
            "invalid_rows": 0,
            "unsupported_rows": 0
        }

        for sheet in prepared:
            category = sheet["category"]
            sheet_name = sheet["sheet_name"]
            seen_keys = set()

            counts = {
                "new_rows": 0,
                "existing_rows": 0,
                "possible_duplicate_rows": 0,
                "missing_student_rows": 0,
                "invalid_rows": 0,
                "unsupported_rows": 0
            }
            details = []
            total_sheet_rows = len(sheet["rows"])

            for item in sheet["rows"]:
                row_number = item["excel_row_number"]
                record = item["record"]
                errors = list(item["validation_errors"])
                status = "new"
                reason = None
                existing_id = None

                # A row with data-validation errors cannot be classified as import-ready.
                if errors:
                    status = "invalid"
                    reason = "Correct the row validation errors before importing."

                elif category == "students":
                    roll = normalize_identifier(record.get("roll_number"))
                    email = normalize_identifier(record.get("email"))
                    found_roll = students_by_roll.get(roll)
                    found_email = students_by_email.get(email)

                    if found_roll:
                        status = "existing"
                        existing_id = found_roll.id
                        reason = "Roll number already exists in the database."
                    elif found_email:
                        status = "existing"
                        existing_id = found_email.id
                        reason = "Email address already exists in the database."
                    elif roll in seen_keys:
                        status = "workbook_duplicate"
                        reason = "Roll number is repeated in this workbook."
                    else:
                        seen_keys.add(roll)

                elif category == "enquiries":
                    mobile = normalize_mobile(record.get("mobile_number"))
                    if mobile in existing_mobiles:
                        status = "possible_duplicate"
                        reason = "Mobile number already exists in enquiries."
                    elif mobile in seen_keys:
                        status = "possible_duplicate"
                        reason = "Mobile number is repeated in this workbook."
                    else:
                        seen_keys.add(mobile)

                elif category == "attendance":
                    roll = normalize_identifier(record.get("roll_number"))
                    attendance_date = parse_import_date(record.get("attendance_date"))
                    student = students_by_roll.get(roll)

                    if student is None:
                        if roll in workbook_student_rolls:
                            status = "new_student_reference"
                            reason = (
                                "Student is present in the Students worksheet but is not "
                                "yet in the database. Import students before attendance."
                            )
                        else:
                            status = "missing_student"
                            reason = "Student roll number does not exist in the database or Students worksheet."
                    elif (student.id, attendance_date) in existing_attendance_keys:
                        status = "existing"
                        reason = "Attendance already exists for this student and date."
                    elif (roll, attendance_date) in seen_keys:
                        status = "workbook_duplicate"
                        reason = "Attendance is repeated for this student and date in this workbook."
                    else:
                        seen_keys.add((roll, attendance_date))

                elif category in {"fee_payments", "expenses"}:
                    status = "unsupported"
                    reason = "Database table is not configured for this category yet."

                # Count the final status once.
                if status == "new":
                    counts["new_rows"] += 1
                elif status in {"existing", "workbook_duplicate"}:
                    counts["existing_rows"] += 1
                elif status == "possible_duplicate":
                    counts["possible_duplicate_rows"] += 1
                elif status in {"missing_student", "new_student_reference"}:
                    counts["missing_student_rows"] += 1
                elif status == "invalid":
                    counts["invalid_rows"] += 1
                elif status == "unsupported":
                    counts["unsupported_rows"] += 1

                # Return non-new rows only to keep response size controlled.
                if status != "new" and len(details) < MAX_ERROR_DETAILS:
                    details.append({
                        "excel_row_number": row_number,
                        "status": status,
                        "existing_record_id": existing_id,
                        "reason": reason,
                        "errors": errors
                    })

            for key in counts:
                totals[key] += counts[key]
            totals["total_data_rows"] += total_sheet_rows

            worksheet_results.append({
                "sheet_name": sheet_name,
                "category": category,
                "total_data_rows": total_sheet_rows,
                **counts,
                "row_details_returned": len(details),
                "details_truncated": sum(counts.values()) - counts["new_rows"] > MAX_ERROR_DETAILS,
                "row_details": details
            })

        return {
            "message": "Database duplicate checking completed.",
            "filename": filename,
            "worksheet_count": len(worksheet_results),
            "summary": totals,
            "worksheets": worksheet_results,
            "database_checked": True,
            "database_saved": False,
            "import_allowed": False,
            "next_step": "Review the database-check report. No records were inserted or changed."
        }

    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Unable to complete database duplicate checking. Check the backend terminal for details."
        )
    finally:
        await file.close()


# ============================================================
# API 6: TRANSACTION-SAFE EXCEL IMPORT
# ============================================================


@router.post("/database-check")
async def check_excel_database(
    file: UploadFile = File(...),
    confirmation_json: str = Form(...),
    current_admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db)
):
    """
    Compare workbook rows with the current database.
    This endpoint performs SELECT queries only; it never saves changes.
    """

    try:
        config_by_name = parse_confirmation_json(confirmation_json)
        filename, extension, file_bytes = await read_excel_upload(file)
        sheets = read_full_workbook(extension, file_bytes)
        successful_sheets = get_confirmed_sheets(sheets, config_by_name)

        # Prepare normalized records and collect database lookup keys.
        prepared = []

        requested_rolls = set()
        requested_emails = set()
        requested_mobiles = set()
        requested_attendance_dates = set()
        requested_receipts = set()
        requested_vouchers = set()

        for sheet_name, sheet in successful_sheets.items():
            config = config_by_name[sheet_name]
            category = config["category"]
            mapping = config["mapping"]

            validate_mapping(
                category,
                mapping,
                sheet["headers"],
                sheet_name
            )

            normalized_rows = []

            for source_record in sheet["records"]:
                record = normalize_sheet_record(source_record, mapping)

                normalized_rows.append({
                    "excel_row_number": source_record["excel_row_number"],
                    "record": record,
                    "validation_errors": validate_import_record(
                        category,
                        record
                    )
                })

                if category in {"students", "attendance"}:
                    roll = normalize_identifier(
                        record.get("roll_number")
                    )
                    if roll:
                        requested_rolls.add(roll)

                if category == "students":
                    email = normalize_identifier(
                        record.get("email")
                    )
                    if email:
                        requested_emails.add(email)

                if category == "enquiries":
                    mobile = normalize_mobile(
                        record.get("mobile_number")
                    )
                    if mobile:
                        requested_mobiles.add(mobile)

                if category == "attendance":
                    attendance_date = parse_import_date(
                        record.get("attendance_date")
                    )
                    if attendance_date:
                        requested_attendance_dates.add(attendance_date)

                if category == "fee_payments":
                    receipt = normalize_identifier(
                        record.get("receipt_number")
                    )
                    if receipt:
                        requested_receipts.add(receipt)

                if category == "expenses":
                    voucher = normalize_identifier(
                        record.get("voucher_number")
                    )
                    if voucher:
                        requested_vouchers.add(voucher)

            prepared.append({
                "sheet_name": sheet_name,
                "category": category,
                "rows": normalized_rows
            })

        # ----------------------------------------------------
        # DATABASE LOOKUPS - READ ONLY
        # ----------------------------------------------------

        # Students
        db_students = []

        if requested_rolls or requested_emails:
            db_students = db.query(Student).all()

        students_by_roll = {}
        students_by_email = {}

        for student in db_students:
            roll = normalize_identifier(student.roll_number)
            email = normalize_identifier(student.email)

            if roll:
                students_by_roll[roll] = student

            if email:
                students_by_email[email] = student

        # Enquiries
        db_enquiries = []

        if requested_mobiles:
            db_enquiries = db.query(StudentEnquiry).all()

        existing_mobiles = {
            normalize_mobile(enquiry.mobile_number)
            for enquiry in db_enquiries
            if normalize_mobile(enquiry.mobile_number)
        }

        # Attendance
        existing_attendance_keys = set()

        relevant_student_ids = {
            student.id
            for roll, student in students_by_roll.items()
            if roll in requested_rolls
        }

        if relevant_student_ids and requested_attendance_dates:
            attendance_rows = (
                db.query(Attendance)
                .filter(
                    Attendance.student_id.in_(relevant_student_ids),
                    Attendance.attendance_date.in_(
                        requested_attendance_dates
                    )
                )
                .all()
            )

            existing_attendance_keys = {
                (row.student_id, row.attendance_date)
                for row in attendance_rows
            }

        # Fee Payments
        db_fee_payments = []

        if requested_receipts:
            db_fee_payments = db.query(FeePayment).all()

        existing_receipts = {}

        for payment in db_fee_payments:
            receipt = normalize_identifier(payment.receipt_number)

            if receipt:
                existing_receipts[receipt] = payment

        # Expenses
        db_expenses = []

        if requested_vouchers:
            db_expenses = db.query(Expense).all()

        existing_vouchers = {}

        for expense in db_expenses:
            voucher = normalize_identifier(expense.voucher_number)

            if voucher:
                existing_vouchers[voucher] = expense

        # ----------------------------------------------------
        # STUDENTS IN THE SAME WORKBOOK
        # ----------------------------------------------------

        workbook_student_rolls = set()

        for sheet in prepared:
            if sheet["category"] == "students":
                for item in sheet["rows"]:
                    roll = normalize_identifier(
                        item["record"].get("roll_number")
                    )

                    if roll and not item["validation_errors"]:
                        workbook_student_rolls.add(roll)

        # ----------------------------------------------------
        # CHECK EACH WORKSHEET
        # ----------------------------------------------------

        worksheet_results = []

        totals = {
            "total_data_rows": 0,
            "new_rows": 0,
            "existing_rows": 0,
            "possible_duplicate_rows": 0,
            "missing_student_rows": 0,
            "invalid_rows": 0,
            "unsupported_rows": 0
        }

        for sheet in prepared:
            category = sheet["category"]
            sheet_name = sheet["sheet_name"]

            seen_keys = set()

            counts = {
                "new_rows": 0,
                "existing_rows": 0,
                "possible_duplicate_rows": 0,
                "missing_student_rows": 0,
                "invalid_rows": 0,
                "unsupported_rows": 0
            }

            details = []
            total_sheet_rows = len(sheet["rows"])

            for item in sheet["rows"]:
                row_number = item["excel_row_number"]
                record = item["record"]
                errors = list(item["validation_errors"])

                status = "new"
                reason = None
                existing_id = None

                # Invalid data
                if errors:
                    status = "invalid"
                    reason = (
                        "Correct the row validation errors before importing."
                    )

                # Students
                elif category == "students":
                    roll = normalize_identifier(
                        record.get("roll_number")
                    )
                    email = normalize_identifier(
                        record.get("email")
                    )

                    found_roll = students_by_roll.get(roll)
                    found_email = students_by_email.get(email)

                    if found_roll:
                        status = "existing"
                        existing_id = found_roll.id
                        reason = (
                            "Roll number already exists in the database."
                        )

                    elif found_email:
                        status = "existing"
                        existing_id = found_email.id
                        reason = (
                            "Email address already exists in the database."
                        )

                    elif roll in seen_keys:
                        status = "workbook_duplicate"
                        reason = (
                            "Roll number is repeated in this workbook."
                        )

                    else:
                        seen_keys.add(roll)

                # Enquiries
                elif category == "enquiries":
                    mobile = normalize_mobile(
                        record.get("mobile_number")
                    )

                    if mobile in existing_mobiles:
                        status = "possible_duplicate"
                        reason = (
                            "Mobile number already exists in enquiries."
                        )

                    elif mobile in seen_keys:
                        status = "possible_duplicate"
                        reason = (
                            "Mobile number is repeated in this workbook."
                        )

                    else:
                        seen_keys.add(mobile)

                # Attendance
                elif category == "attendance":
                    roll = normalize_identifier(
                        record.get("roll_number")
                    )

                    attendance_date = parse_import_date(
                        record.get("attendance_date")
                    )

                    student = students_by_roll.get(roll)

                    if student is None:
                        if roll in workbook_student_rolls:
                            status = "new_student_reference"
                            reason = (
                                "Student is present in the Students worksheet "
                                "but is not yet in the database. "
                                "Import students before attendance."
                            )
                        else:
                            status = "missing_student"
                            reason = (
                                "Student roll number does not exist in "
                                "the database or Students worksheet."
                            )

                    elif (
                        student.id,
                        attendance_date
                    ) in existing_attendance_keys:
                        status = "existing"
                        reason = (
                            "Attendance already exists for this student "
                            "and date."
                        )

                    elif (roll, attendance_date) in seen_keys:
                        status = "workbook_duplicate"
                        reason = (
                            "Attendance is repeated for this student "
                            "and date in this workbook."
                        )

                    else:
                        seen_keys.add((roll, attendance_date))

                # Fee Payments
                elif category == "fee_payments":
                    receipt = normalize_identifier(
                        record.get("receipt_number")
                    )

                    existing_payment = existing_receipts.get(receipt)

                    if existing_payment:
                        status = "existing"
                        existing_id = existing_payment.id
                        reason = (
                            "Receipt number already exists in fee payments."
                        )

                    elif receipt in seen_keys:
                        status = "workbook_duplicate"
                        reason = (
                            "Receipt number is repeated in this workbook."
                        )

                    else:
                        seen_keys.add(receipt)

                # Expenses
                elif category == "expenses":
                    voucher = normalize_identifier(
                        record.get("voucher_number")
                    )

                    existing_expense = existing_vouchers.get(voucher)

                    if existing_expense:
                        status = "existing"
                        existing_id = existing_expense.id
                        reason = (
                            "Voucher number already exists in expenses."
                        )

                    elif voucher in seen_keys:
                        status = "workbook_duplicate"
                        reason = (
                            "Voucher number is repeated in this workbook."
                        )

                    else:
                        seen_keys.add(voucher)

                # ------------------------------------------------
                # COUNT THE FINAL ROW STATUS
                # ------------------------------------------------

                if status == "new":
                    counts["new_rows"] += 1

                elif status in {"existing", "workbook_duplicate"}:
                    counts["existing_rows"] += 1

                elif status == "possible_duplicate":
                    counts["possible_duplicate_rows"] += 1

                elif status in {
                    "missing_student",
                    "new_student_reference"
                }:
                    counts["missing_student_rows"] += 1

                elif status == "invalid":
                    counts["invalid_rows"] += 1

                elif status == "unsupported":
                    counts["unsupported_rows"] += 1

                # Keep non-new row details in the response.
                if status != "new" and len(details) < MAX_ERROR_DETAILS:
                    details.append({
                        "excel_row_number": row_number,
                        "status": status,
                        "existing_record_id": existing_id,
                        "reason": reason,
                        "errors": errors
                    })

            # Add worksheet totals to workbook totals.
            for key in counts:
                totals[key] += counts[key]

            totals["total_data_rows"] += total_sheet_rows

            worksheet_results.append({
                "sheet_name": sheet_name,
                "category": category,
                "total_data_rows": total_sheet_rows,
                **counts,
                "row_details_returned": len(details),
                "details_truncated": (
                    sum(counts.values()) - counts["new_rows"]
                    > MAX_ERROR_DETAILS
                ),
                "row_details": details
            })

        # ----------------------------------------------------
        # FINAL RESPONSE
        # ----------------------------------------------------

        return {
            "message": "Database duplicate checking completed.",
            "filename": filename,
            "worksheet_count": len(worksheet_results),
            "summary": totals,
            "worksheets": worksheet_results,
            "database_checked": True,
            "database_saved": False,
            "import_allowed": False,
            "next_step": (
                "Review the database-check report. "
                "No records were inserted or changed."
            )
        }

    except HTTPException:
        raise

    except Exception:
        db.rollback()

        raise HTTPException(
            status_code=400,
            detail=(
                "Unable to complete database duplicate checking. "
                "Check the backend terminal for details."
            )
        )

    finally:
        await file.close()


        # ----------------------------------------------------
        # 1. Prepare and validate every row before writing
        # ----------------------------------------------------

        prepared = []
        errors = []

        for sheet_name, sheet in successful_sheets.items():
            config = config_by_name[sheet_name]
            category = config["category"]
            mapping = config["mapping"]

            validate_mapping(
                category, mapping, sheet["headers"], sheet_name
            )

            rows = []

            for source_record in sheet["records"]:
                record = normalize_sheet_record(
                    source_record, mapping
                )

                row_number = source_record["excel_row_number"]
                row_errors = validate_import_record(category, record)

                rows.append({
                    "row_number": row_number,
                    "record": record,
                    "errors": row_errors
                })

                if row_errors:
                    errors.append({
                        "sheet_name": sheet_name,
                        "excel_row_number": row_number,
                        "errors": row_errors
                    })

            prepared.append({
                "sheet_name": sheet_name,
                "category": category,
                "rows": rows
            })

        if errors:
            raise HTTPException(
                status_code=422,
                detail={
                    "message": "Import stopped because validation errors were found.",
                    "error_count": len(errors),
                    "errors": errors[:MAX_ERROR_DETAILS],
                    "database_saved": False
                }
            )

        # ----------------------------------------------------
        # 2. Start transaction and prepare import counters
        # ----------------------------------------------------

        db.rollback()

        counts = {
            "students": {"inserted": 0, "skipped": 0},
            "enquiries": {"inserted": 0, "skipped": 0},
            "attendance": {"inserted": 0, "skipped": 0},
            "fee_payments": {"inserted": 0, "skipped": 0},
            "expenses": {"inserted": 0, "skipped": 0}
        }

        skipped_details = []
        student_by_roll = {}

        try:
            # ------------------------------------------------
            # 3. Import students first
            # ------------------------------------------------

            for sheet in prepared:
                if sheet["category"] != "students":
                    continue

                for item in sheet["rows"]:
                    record = item["record"]

                    roll = str(record["roll_number"]).strip()
                    email = str(record["email"]).strip().lower()

                    existing = db.query(Student).filter(
                        (Student.roll_number == roll) |
                        (Student.email == email)
                    ).first()

                    if existing:
                        counts["students"]["skipped"] += 1
                        skipped_details.append({
                            "category": "students",
                            "excel_row_number": item["row_number"],
                            "reason": "Roll number or email already exists."
                        })

                        if normalize_identifier(existing.roll_number) == normalize_identifier(roll):
                            student_by_roll[normalize_identifier(roll)] = existing
                        continue

                    student = Student(
                        roll_number=roll,
                        full_name=str(record["full_name"]).strip(),
                        email=email,
                        department=str(record["department"]).strip(),
                        course_title=str(record["course_title"]).strip()
                    )

                    db.add(student)
                    db.flush()

                    student_by_roll[normalize_identifier(roll)] = student
                    counts["students"]["inserted"] += 1

            # Load existing students too, so attendance and fees
            # can refer to students already in the database.
            all_students = db.query(Student).all()

            for student in all_students:
                student_by_roll[
                    normalize_identifier(student.roll_number)
                ] = student

            # ------------------------------------------------
            # 4. Import enquiries
            # ------------------------------------------------

            for sheet in prepared:
                if sheet["category"] != "enquiries":
                    continue

                for item in sheet["rows"]:
                    record = item["record"]
                    mobile = normalize_mobile(record["mobile_number"])

                    existing = db.query(StudentEnquiry).filter(
                        StudentEnquiry.mobile_number == str(
                            record["mobile_number"]
                        ).strip()
                    ).first()

                    if existing:
                        counts["enquiries"]["skipped"] += 1
                        skipped_details.append({
                            "category": "enquiries",
                            "excel_row_number": item["row_number"],
                            "reason": "Mobile number already exists."
                        })
                        continue

                    enquiry_date = parse_import_date(
                        record.get("enquiry_date")
                    ) or date.today()

                    enquiry = StudentEnquiry(
                        full_name=str(record["full_name"]).strip(),
                        mobile_number=str(
                            record["mobile_number"]
                        ).strip(),
                        qualification=str(
                            record.get("qualification") or "Not provided"
                        ).strip(),
                        email=(
                            str(record["email"]).strip()
                            if has_content(record.get("email"))
                            else None
                        ),
                        course_interested=str(
                            record.get("interested_course") or "Not specified"
                        ).strip(),
                        enquiry_date=enquiry_date,
                        status=str(
                            record.get("follow_up_status") or "Enquiry"
                        ).strip(),
                        remarks=None
                    )

                    db.add(enquiry)
                    counts["enquiries"]["inserted"] += 1

            db.flush()

            # ------------------------------------------------
            # 5. Import attendance
            # ------------------------------------------------

            for sheet in prepared:
                if sheet["category"] != "attendance":
                    continue

                for item in sheet["rows"]:
                    record = item["record"]
                    roll = normalize_identifier(record["roll_number"])
                    student = student_by_roll.get(roll)

                    if student is None:
                        raise ValueError(
                            f"Attendance row {item['row_number']} in "
                            f"'{sheet['sheet_name']}' references unknown "
                            f"student roll number '{record['roll_number']}'."
                        )

                    attendance_date = parse_import_date(
                        record["attendance_date"]
                    )

                    existing = db.query(Attendance).filter(
                        Attendance.student_id == student.id,
                        Attendance.attendance_date == attendance_date
                    ).first()

                    if existing:
                        counts["attendance"]["skipped"] += 1
                        skipped_details.append({
                            "category": "attendance",
                            "excel_row_number": item["row_number"],
                            "reason": "Attendance already exists for this student and date."
                        })
                        continue

                    check_in = parse_import_datetime(
                        record.get("check_in_time"), attendance_date
                    )
                    check_out = parse_import_datetime(
                        record.get("check_out_time"), attendance_date
                    )

                    attendance = Attendance(
                        student_id=student.id,
                        attendance_date=attendance_date,
                        status=str(record["status"]).strip().title(),
                        check_in_time=check_in,
                        check_out_time=check_out,
                        remarks=(
                            str(record["remarks"]).strip()
                            if has_content(record.get("remarks"))
                            else None
                        )
                    )

                    db.add(attendance)
                    counts["attendance"]["inserted"] += 1

            db.flush()

            # ------------------------------------------------
            # 6. Import fee payments
            # ------------------------------------------------

            for sheet in prepared:
                if sheet["category"] != "fee_payments":
                    continue

                for item in sheet["rows"]:
                    record = item["record"]

                    existing = db.query(FeePayment).filter(
                        FeePayment.receipt_number == str(
                            record["receipt_number"]
                        ).strip()
                    ).first()

                    if existing:
                        counts["fee_payments"]["skipped"] += 1
                        skipped_details.append({
                            "category": "fee_payments",
                            "excel_row_number": item["row_number"],
                            "reason": "Receipt number already exists."
                        })
                        continue

                    roll = normalize_identifier(record["roll_number"])
                    student = student_by_roll.get(roll)

                    if student is None:
                        raise ValueError(
                            f"Fee payment row {item['row_number']} "
                            f"references unknown student roll number "
                            f"'{record['roll_number']}'."
                        )

                    payment = FeePayment(
                        receipt_number=str(
                            record["receipt_number"]
                        ).strip(),
                        student_id=student.id,
                        student_roll_number=student.roll_number,
                        student_name=(
                            str(record.get("student_name")).strip()
                            if has_content(record.get("student_name"))
                            else student.full_name
                        ),
                        payment_date=parse_import_date(
                            record["payment_date"]
                        ),
                        amount=Decimal(str(record["amount"]).strip()),
                        payment_mode=str(
                            record.get("payment_mode") or "Other"
                        ).strip(),
                        fee_head=str(
                            record.get("fee_head") or "General"
                        ).strip()
                    )

                    db.add(payment)
                    counts["fee_payments"]["inserted"] += 1

            db.flush()

            # ------------------------------------------------
            # 7. Import expenses
            # ------------------------------------------------

            for sheet in prepared:
                if sheet["category"] != "expenses":
                    continue

                for item in sheet["rows"]:
                    record = item["record"]

                    existing = db.query(Expense).filter(
                        Expense.voucher_number == str(
                            record["voucher_number"]
                        ).strip()
                    ).first()

                    if existing:
                        counts["expenses"]["skipped"] += 1
                        skipped_details.append({
                            "category": "expenses",
                            "excel_row_number": item["row_number"],
                            "reason": "Voucher number already exists."
                        })
                        continue

                    expense = Expense(
                        voucher_number=str(
                            record["voucher_number"]
                        ).strip(),
                        expense_date=parse_import_date(
                            record["expense_date"]
                        ),
                        category=str(record["category"]).strip(),
                        description=str(
                            record.get("description") or record["category"]
                        ).strip(),
                        amount=Decimal(str(record["amount"]).strip()),
                        paid_to=(
                            str(record["paid_to"]).strip()
                            if has_content(record.get("paid_to"))
                            else None
                        ),
                        payment_method=str(
                            record.get("payment_method") or "Other"
                        ).strip()
                    )

                    db.add(expense)
                    counts["expenses"]["inserted"] += 1

            # ------------------------------------------------
            # 8. Commit everything together
            # ------------------------------------------------

            db.commit()

        except Exception:
            db.rollback()
            raise

        total_inserted = sum(
            item["inserted"] for item in counts.values()
        )
        total_skipped = sum(
            item["skipped"] for item in counts.values()
        )

        return {
            "message": "Excel workbook import completed successfully.",
            "filename": filename,
            "summary": {
                "inserted_rows": total_inserted,
                "skipped_rows": total_skipped,
                "database_saved": True
            },
            "category_results": counts,
            "skipped_details": skipped_details[:MAX_ERROR_DETAILS],
            "database_saved": True,
            "transaction_status": "committed"
        }

    except HTTPException:
        db.rollback()
        raise

    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Excel import failed. All changes were rolled back.",
                "reason": str(exc),
                "database_saved": False,
                "transaction_status": "rolled_back"
            }
        )

    finally:
        await file.close()
