
from app.ai.graph import attendance_graph

questions = [
    "What is Balaji's attendance percentage?",
    "Show Balaji's attendance details."
]

for question in questions:

    result = attendance_graph.invoke({
        "question": question
    })

    print("\nQuestion:", question)
    print("AI Assistant:")
    print(result["response"])
    print("-" * 40)
