
import re
from difflib import SequenceMatcher


# Standard categories and their accepted Excel column headings.
CATEGORY_FIELDS = {
    "students": {
        "roll_number": [
            "roll no", "roll number", "register number",
            "registration number", "admission number",
            "student id", "reg no"
        ],
        "full_name": [
            "student name", "name", "full name",
            "candidate name", "learner name"
        ],
        "email": [
            "email", "email id", "email address"
        ],
        "department": [
            "department", "dept", "branch"
        ],
        "course_title": [
            "course", "course name", "course title",
            "program", "programme"
        ],
    },

    "enquiries": {
        "full_name": [
            "candidate", "candidate name", "student name",
            "name", "full name", "enquirer name"
        ],
        "mobile_number": [
            "mobile", "mobile number", "phone",
            "phone number", "contact number"
        ],
        "email": [
            "email", "email id", "email address"
        ],
        "qualification": [
            "qualification", "education",
            "educational qualification"
        ],
        "interested_course": [
            "interested course", "course",
            "course interested", "enquiry course"
        ],
        "enquiry_date": [
            "enquiry date", "inquiry date",
            "date", "created date"
        ],
        "follow_up_status": [
            "follow up status", "follow-up status",
            "status", "enquiry status"
        ],
    },

    "attendance": {
        "roll_number": [
            "roll no", "roll number", "register number",
            "registration number", "student id"
        ],
        "full_name": [
            "name", "student name", "full name"
        ],
        "attendance_date": [
            "date", "attendance date", "day"
        ],
        "status": [
            "attendance status", "status",
            "present status"
        ],
        "check_in_time": [
            "in time", "check in", "check in time",
            "entry time"
        ],
        "check_out_time": [
            "out time", "check out", "check out time",
            "exit time"
        ],
        "remarks": [
            "remarks", "comments", "notes"
        ],
    },

    "fee_payments": {
        "receipt_number": [
            "receipt no", "receipt number",
            "receipt", "transaction id"
        ],
        "roll_number": [
            "student roll", "roll no", "roll number",
            "register number"
        ],
        "student_name": [
            "student", "student name", "name"
        ],
        "payment_date": [
            "paid on", "payment date",
            "date", "received date"
        ],
        "amount": [
            "amount received", "amount", "paid amount",
            "payment amount"
        ],
        "payment_mode": [
            "payment mode", "payment method",
            "mode", "method"
        ],
        "fee_head": [
            "fee head", "fee type", "fee category",
            "description"
        ],
    },

    "expenses": {
        "voucher_number": [
            "voucher", "voucher no", "voucher number",
            "bill number"
        ],
        "expense_date": [
            "expense date", "date", "bill date"
        ],
        "category": [
            "expense category", "category",
            "expense type"
        ],
        "description": [
            "details", "description",
            "particulars", "purpose"
        ],
        "amount": [
            "amount", "amount inr", "expense amount",
            "total amount"
        ],
        "paid_to": [
            "paid to", "vendor", "supplier",
            "recipient"
        ],
        "payment_method": [
            "payment method", "payment mode",
            "method"
        ],
    },
}


CATEGORY_NAMES = {
    "students": ["student", "students", "student records"],
    "enquiries": ["enquiry", "enquiries", "inquiry", "admission"],
    "attendance": ["attendance", "daily attendance"],
    "fee_payments": ["fee", "fees", "fee collection", "payments"],
    "expenses": ["expense", "expenses", "office expenses"],
}


def normalize(value):
    """Normalize Excel headings for comparison."""
    value = str(value or "").strip().lower()
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return " ".join(value.split())


def detect_category(sheet_name, headers):
    """Identify the most likely worksheet category."""

    normalized_headers = {
        normalize(header) for header in headers if normalize(header)
    }

    results = []

    for category, fields in CATEGORY_FIELDS.items():
        matched_fields = []

        for field, aliases in fields.items():
            normalized_aliases = {
                normalize(alias) for alias in aliases
            }

            if normalized_headers.intersection(normalized_aliases):
                matched_fields.append(field)

        score = len(matched_fields)

        # Sheet-name hints help when headings are ambiguous.
        normalized_sheet = normalize(sheet_name)

        name_bonus = any(
            normalize(name) in normalized_sheet
            for name in CATEGORY_NAMES[category]
        )

        if name_bonus:
            score += 2

        results.append({
            "category": category,
            "matched_fields": matched_fields,
            "score": score,
            "name_match": name_bonus
        })

    results.sort(key=lambda item: item["score"], reverse=True)

    if not results or results[0]["score"] == 0:
        return {
            "category": "unknown",
            "confidence": 0,
            "matched_fields": []
        }

    best = results[0]
    second_score = results[1]["score"] if len(results) > 1 else 0

    confidence = round(
        min(100, (best["score"] / max(
            len(CATEGORY_FIELDS[best["category"]]), 1
        )) * 100),
        2
    )

    # Avoid pretending that an ambiguous classification is certain.
    if best["score"] == second_score:
        return {
            "category": "unknown",
            "confidence": 0,
            "matched_fields": [],
            "suggested_categories": [
                results[0]["category"],
                results[1]["category"]
            ]
        }

    return {
        "category": best["category"],
        "confidence": confidence,
        "matched_fields": best["matched_fields"]
    }


def suggest_column_mapping(category, headers):
    """Suggest mappings from uploaded Excel headings to standard fields."""

    if category not in CATEGORY_FIELDS:
        return {
            "mapping": {},
            "unmapped_headers": list(headers)
        }

    fields = CATEGORY_FIELDS[category]
    mapping = {}
    used_headers = set()

    for field, aliases in fields.items():
        normalized_aliases = {
            normalize(alias) for alias in aliases
        }

        # Exact normalized match first.
        for header in headers:
            if header in used_headers:
                continue

            if normalize(header) in normalized_aliases:
                mapping[field] = {
                    "excel_column": header,
                    "confidence": 100
                }
                used_headers.add(header)
                break

        # Conservative fuzzy match for unfamiliar headings.
        if field not in mapping:
            candidates = []

            for header in headers:
                if header in used_headers:
                    continue

                similarity = max(
                    SequenceMatcher(
                        None,
                        normalize(header),
                        alias
                    ).ratio()
                    for alias in normalized_aliases
                )

                if similarity >= 0.88:
                    candidates.append((similarity, header))

            if candidates:
                candidates.sort(reverse=True)
                similarity, selected_header = candidates[0]

                mapping[field] = {
                    "excel_column": selected_header,
                    "confidence": round(similarity * 100, 2)
                }
                used_headers.add(selected_header)

    unmapped = [
        header for header in headers
        if header not in used_headers
    ]

    return {
        "mapping": mapping,
        "unmapped_headers": unmapped
    }
