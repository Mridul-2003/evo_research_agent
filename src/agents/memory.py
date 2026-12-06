from collections import deque
from threading import RLock

MAX_TURNS = 10
_sessions: dict[str, deque[dict[str, str]]] = {}
_lock = RLock()


def get_history(session_id: str) -> list[dict[str, str]]:
    with _lock:
        return list(_sessions.get(session_id, ()))


def save_turn(session_id: str, user_text: str, assistant_text: str) -> None:
    with _lock:
        history = _sessions.setdefault(session_id, deque(maxlen=MAX_TURNS * 2))
        history.extend(({"role": "user", "content": user_text}, {"role": "assistant", "content": assistant_text}))


def clear_history(session_id: str) -> None:
    with _lock:
        _sessions.pop(session_id, None)
