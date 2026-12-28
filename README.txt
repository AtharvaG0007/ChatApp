ATHARVA CHAT - LOCAL DEVELOPMENT

1. Install dependencies:
   py -m pip install -r requirements.txt

2. Run the application:
   py -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload

3. Open:
   http://127.0.0.1:8000

Project files:
- main.py: FastAPI app and WebSocket room server
- frontend/index.html: chat interface
- frontend/style.css: responsive premium-light styling
- frontend/app.js: interface and WebSocket client

Important:
This is a prototype. Messages are not saved. The demo rooms are not private:
anyone who knows a room ID can join and read messages. There is no real
authentication, encryption, database, upload handling, or production security.
Do not use it for confidential conversations.
