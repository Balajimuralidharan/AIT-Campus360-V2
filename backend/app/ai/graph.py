
from typing import TypedDict, NotRequired
from langgraph.graph import StateGraph, START, END

from app.database import SessionLocal
from app.models import Student, Attendance


class AttendanceState(TypedDict):
    question: str
    response: NotRequired[str]
    intent: NotRequired[str]
    student_id: NotRequired[int]
    student_name: NotRequired[str]


# 1. Identify the question and student
def classify_question(state: AttendanceState):

    question = state["question"].lower()

    db = SessionLocal()

    try:
        students = db.query(Student).all()

        matched_student = None

        for student in students:
            name = student.full_name.lower()

            if name in question or any(
                len(part) > 2 and part in question
                for part in name.split()
            ):
                matched_student = student
                break

        if matched_student:
            return {
                "intent": "student_report",
                "student_id": matched_student.id,
                "student_name": matched_student.full_name
            }

        if any(word in question for word in [
            "percentage", "details", "report"
        ]):
            return {"intent": "student_not_found"}

        if "student" in question and any(
            word in question for word in [
                "total", "how many", "registered"
            ]
        ):
            return {"intent": "students"}

        if "present" in question:
            return {"intent": "present"}

        if "absent" in question:
            return {"intent": "absent"}

        if "late" in question:
            return {"intent": "late"}

        return {"intent": "summary"}

    finally:
        db.close()


# 2. Retrieve data from MySQL
def get_attendance_data(state: AttendanceState):

    db = SessionLocal()

    try:
        intent = state["intent"]

        if intent == "student_not_found":
            return "Sorry, I could not find that student. Please check the name."

        if intent == "student_report":

            student_id = state["student_id"]

            records = db.query(Attendance).filter(
                Attendance.student_id == student_id
            ).all()

            total = len(records)

            present = sum(
                1 for record in records
                if record.status == "Present"
            )

            absent = sum(
                1 for record in records
                if record.status == "Absent"
            )

            late = sum(
                1 for record in records
                if record.status == "Late"
            )

            attended = present + late

            percentage = (
                (attended / total) * 100 if total > 0 else 0
            )

            return (
                f"Student: {state['student_name']}\n"
                f"Total Attendance Days: {total}\n"
                f"Present Days: {present}\n"
                f"Absent Days: {absent}\n"
                f"Late Days: {late}\n"
                f"Attendance Percentage: {percentage:.2f}%"
            )

        if intent == "students":
            count = db.query(Student).count()
            return f"Total registered students: {count}"

        if intent == "present":
            count = db.query(Attendance).filter(
                Attendance.status == "Present"
            ).count()
            return f"Total present records: {count}"

        if intent == "absent":
            count = db.query(Attendance).filter(
                Attendance.status == "Absent"
            ).count()
            return f"Total absent records: {count}"

        if intent == "late":
            count = db.query(Attendance).filter(
                Attendance.status == "Late"
            ).count()
            return f"Total late records: {count}"

        students = db.query(Student).count()
        records = db.query(Attendance).count()

        present = db.query(Attendance).filter(
            Attendance.status == "Present"
        ).count()

        absent = db.query(Attendance).filter(
            Attendance.status == "Absent"
        ).count()

        late = db.query(Attendance).filter(
            Attendance.status == "Late"
        ).count()

        return (
            f"Total students: {students}\n"
            f"Total attendance records: {records}\n"
            f"Present: {present}\n"
            f"Absent: {absent}\n"
            f"Late: {late}"
        )

    finally:
        db.close()


# 3. Generate assistant response
def attendance_assistant(state: AttendanceState):

    result = get_attendance_data(state)

    return {"response": result}


# 4. Build LangGraph
builder = StateGraph(AttendanceState)

builder.add_node("classify_question", classify_question)
builder.add_node("attendance_assistant", attendance_assistant)

builder.add_edge(START, "classify_question")
builder.add_edge("classify_question", "attendance_assistant")
builder.add_edge("attendance_assistant", END)

attendance_graph = builder.compile()
