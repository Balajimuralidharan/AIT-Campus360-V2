
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.ai.graph import attendance_graph
from app.security import get_current_admin


router = APIRouter(
    prefix="/api/ai",
    tags=["AI Assistant"],
    dependencies=[Depends(get_current_admin)]
)


class ChatRequest(BaseModel):
    question: str


class ChatResponse(BaseModel):
    question: str
    answer: str


@router.post("/chat", response_model=ChatResponse)
def chat_with_ai(request: ChatRequest):

    try:
        result = attendance_graph.invoke({
            "question": request.question
        })

        return {
            "question": request.question,
            "answer": result["response"]
        }

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"AI Assistant Error: {str(error)}"
        )
