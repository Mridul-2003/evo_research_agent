import json
import logging
import os
import time
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from src.agents.memory import clear_history, get_history, save_turn
from src.agents.research import research, research_stream

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
app = FastAPI(title="Research Agent API", version="1.0.0")
logger = logging.getLogger(__name__)


class ResearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)


class ResearchResponse(BaseModel):
    answer: str


class ChatRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    provider: str = "openai"
    model: str = "gpt-4o-mini"
    api_key: str = Field(min_length=1, max_length=512)


class ChatResponse(BaseModel):
    answer: str
    session_id: str
    memory_turns: int


class ResetRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=128)


def sse_event(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def stream_chat(request: ChatRequest):
    if request.provider not in {"openai", "gemini"}:
        yield sse_event({"type": "error", "message": "Choose OpenAI or Gemini as the provider."})
        return
    session_id = request.session_id or str(uuid4())
    history = get_history(session_id)
    answer = []
    yield sse_event({"type": "session", "session_id": session_id})
    try:
        for event in research_stream(request.query.strip(), history, request.provider, request.model, request.api_key):
            if event["type"] == "token":
                answer.append(event["text"])
            yield sse_event(event)
        save_turn(session_id, request.query.strip(), "".join(answer))
        yield sse_event({"type": "done", "session_id": session_id, "memory_turns": len(get_history(session_id)) // 2})
    except Exception as error:
        logger.exception("Streaming chat request failed")
        yield sse_event({"type": "error", "message": str(error)})


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/research", response_model=ResearchResponse)
def research_endpoint(request: ResearchRequest) -> ResearchResponse:
    logger.info("Accepted research API request")
    try:
        response = ResearchResponse(answer=research(request.query.strip()))
        logger.info("Research API request completed")
        return response
    except Exception as error:
        logger.exception("Research API request failed")
        raise HTTPException(status_code=502, detail=str(error)) from error


@app.post("/chat", response_model=ChatResponse)
def chat_endpoint(request: ChatRequest) -> ChatResponse:
    if request.provider not in {"openai", "gemini"}:
        raise HTTPException(status_code=422, detail="Choose OpenAI or Gemini as the provider.")
    session_id = request.session_id or str(uuid4())
    history = get_history(session_id)
    logger.info("Chat request started with %s remembered messages", len(history))
    try:
        answer = research(request.query.strip(), history=history, provider=request.provider, model_name=request.model, api_key=request.api_key)
        save_turn(session_id, request.query.strip(), answer)
        memory_turns = len(get_history(session_id)) // 2
        return ChatResponse(answer=answer, session_id=session_id, memory_turns=memory_turns)
    except Exception as error:
        logger.exception("Chat request failed")
        raise HTTPException(status_code=502, detail=str(error)) from error


@app.post("/chat/reset")
def reset_chat(request: ResetRequest) -> dict[str, str]:
    clear_history(request.session_id)
    return {"status": "cleared"}


@app.post("/chat/stream")
def chat_stream_endpoint(request: ChatRequest) -> StreamingResponse:
    logger.info("Streaming chat request accepted")
    return StreamingResponse(stream_chat(request), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


