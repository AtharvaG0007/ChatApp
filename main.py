from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Set
from urllib.parse import unquote

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(
    title="Atharva Chat API",
    description="A lightweight real-time chat application",
    version="1.0.0",
)

# Demo-only in-memory room connections. Messages are not persisted.
rooms: Dict[str, Set[WebSocket]] = defaultdict(set)
usernames: Dict[WebSocket, str] = {}


@app.get("/api/health")
async def health():
    return {"status": "healthy", "app": "Atharva Chat"}


@app.get("/")
async def index():
    return FileResponse(FRONTEND_DIR / "index.html")


app.mount("/static", StaticFiles(directory=FRONTEND_DIR), name="static")


@app.websocket("/ws/{room_id}")
async def chat_socket(websocket: WebSocket, room_id: str):
    username = websocket.query_params.get("username", "Guest").strip()[:32] or "Guest"
    room_id = unquote(room_id)[:80]

    await websocket.accept()
    rooms[room_id].add(websocket)
    usernames[websocket] = username

    joined = {
        "type": "system",
        "message": f"{username} joined the conversation",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    await broadcast(room_id, joined)

    try:
        while True:
            payload = await websocket.receive_json()
            message_text = str(payload.get("message", "")).strip()

            if not message_text:
                continue

            message = {
                "type": "message",
                "username": username,
                "message": message_text[:4000],
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
            await broadcast(room_id, message)

    except WebSocketDisconnect:
        pass
    finally:
        rooms[room_id].discard(websocket)
        usernames.pop(websocket, None)
        if not rooms[room_id]:
            rooms.pop(room_id, None)
        else:
            await broadcast(room_id, {
                "type": "system",
                "message": f"{username} left the conversation",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })


async def broadcast(room_id: str, payload: dict):
    disconnected = []
    for connection in list(rooms.get(room_id, set())):
        try:
            await connection.send_json(payload)
        except Exception:
            disconnected.append(connection)

    for connection in disconnected:
        rooms[room_id].discard(connection)
        usernames.pop(connection, None)
