
from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StudentCreate(BaseModel):
    roll_number: str = Field(min_length=2, max_length=30)
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    department: str = Field(min_length=2, max_length=100)
    course_title: str = Field(min_length=2, max_length=150)


class StudentUpdate(StudentCreate):
    pass


class StudentRead(BaseModel):
    id: int
    roll_number: str
    full_name: str
    email: EmailStr
    department: str
    course_title: str = ""
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)



from datetime import date


class StudentEnquiryCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    qualification: str = Field(min_length=2, max_length=120)
    mobile_number: str = Field(min_length=7, max_length=20)
    email: EmailStr | None = None
    course_interested: str = Field(min_length=2, max_length=150)
    enquiry_date: date | None = None
    remarks: str | None = Field(default=None, max_length=500)


class StudentEnquiryUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    qualification: str | None = Field(default=None, min_length=2, max_length=120)
    mobile_number: str | None = Field(default=None, min_length=7, max_length=20)
    email: EmailStr | None = None
    course_interested: str | None = Field(default=None, min_length=2, max_length=150)
    enquiry_date: date | None = None
    remarks: str | None = Field(default=None, max_length=500)
    status: str | None = None
    not_joined_reason: str | None = Field(default=None, max_length=255)


class StudentEnquiryRead(BaseModel):
    id: int
    full_name: str
    qualification: str
    mobile_number: str
    email: EmailStr | None
    course_interested: str
    enquiry_date: date
    remarks: str | None
    status: str
    not_joined_reason: str | None
    joined_student_id: int | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudentEnquiryConvert(BaseModel):
    roll_number: str = Field(min_length=2, max_length=30)
    department: str = Field(min_length=2, max_length=100)
    email: EmailStr | None = None