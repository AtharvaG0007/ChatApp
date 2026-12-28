const conversations = [
  { id: "general", name: "General Chat", initials: "G", preview: "Start a conversation here", time: "Now" },
  { id: "friends", name: "Friends", initials: "F", preview: "A space for your friends", time: "Now" },
  { id: "project-team", name: "Project Team", initials: "P", preview: "Discuss your latest project", time: "Now" }
];

const params = new URLSearchParams(location.search);
const requestedRoom = (params.get("room") || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 48);
if (requestedRoom && !conversations.some((room) => room.id === requestedRoom)) {
  conversations.push({ id: requestedRoom, name: requestedRoom.replace(/-/g, " ").replace(/\\b\\w/g, (c) => c.toUpperCase()), initials: "C", preview: "You joined this room", time: "Now" });
}

const state = {
  username: localStorage.getItem("atharva_chat_name") || "",
  activeId: requestedRoom || "general",
  socket: null,
  connected: false,
  histories: {},
  reconnectTimer: null,
  manuallySwitching: false
};

const $ = (id) => document.getElementById(id);
const chatList = $("chatList");
const messages = $("messages");
const messageInput = $("messageInput");

function initials(name) {
  return (name || "?").trim().slice(0, 1).toUpperCase();
}
function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}
function activeConversation() {
  return conversations.find((item) => item.id === state.activeId);
}
function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  window.setTimeout(() => node.classList.remove("show"), 2400);
}
function renderList(filter = "") {
  chatList.innerHTML = "";
  const filtered = conversations.filter((item) =>
    item.name.toLowerCase().includes(filter.toLowerCase())
  );
  $("chatCount").textContent = filtered.length;
  filtered.forEach((item) => {
    const button = document.createElement("button");
    button.className = `chat-item ${item.id === state.activeId ? "active" : ""}`;
    button.innerHTML = `
      <span class="avatar">${escapeText(item.initials)}</span>
      <span class="chat-copy">
        <span class="chat-topline"><strong>${escapeText(item.name)}</strong><span class="chat-time">${escapeText(item.time)}</span></span>
        <span class="chat-preview">${escapeText(item.preview)}</span>
      </span>`;
    button.addEventListener("click", () => selectConversation(item.id));
    chatList.appendChild(button);
  });
  if (!filtered.length) chatList.innerHTML = '<p class="system-message">No conversations found.</p>';
}
function renderHeader() {
  const item = activeConversation();
  $("activeName").textContent = item.name;
  $("activeAvatar").textContent = item.initials;
  $("detailsName").textContent = item.name;
  $("detailsAvatar").textContent = item.initials;
  $("roomIdLabel").textContent = item.id;
  $("activeStatus").textContent = state.connected ? "Connected · shared room" : "Connecting to conversation…";
  $("detailsConnection").textContent = state.connected ? "Connected" : "Not connected";
}
function setConnection(connected) {
  state.connected = connected;
  $("connectionIndicator").classList.toggle("connected", connected);
  $("connectionLabel").textContent = connected ? "Connected" : "Connecting…";
  messageInput.disabled = !connected;
  $("sendButton").disabled = !connected;
  renderHeader();
}
function renderEmpty() {
  messages.innerHTML = `<div class="empty-state" id="emptyState"><div class="empty-art"><div class="empty-bubble bubble-one"></div><div class="empty-bubble bubble-two"></div><span>✦</span></div><h2>Say hello in ${escapeText(activeConversation().name)}.</h2><p>Messages from people connected to this same room will appear here.</p></div>`;
}
function renderMessage(payload) {
  $("emptyState")?.remove();
  if (payload.type === "system") {
    const system = document.createElement("div");
    system.className = "system-message";
    system.textContent = payload.message;
    messages.appendChild(system);
    messages.scrollTop = messages.scrollHeight;
    return;
  }
  const mine = payload.username === state.username;
  const row = document.createElement("div");
  row.className = `message-row ${mine ? "mine" : ""}`;
  const time = payload.timestamp ? new Date(payload.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  row.innerHTML = `
    ${mine ? "" : `<span class="message-avatar">${escapeText(initials(payload.username))}</span>`}
    <div class="message-content">
      ${mine ? "" : `<div class="message-author">${escapeText(payload.username)}</div>`}
      <div class="message-bubble">${escapeText(payload.message)}</div>
      <div class="message-meta">${time}${mine ? " · You" : ""}</div>
    </div>`;
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
}
function cacheAndRender(payload) {
  if (!state.histories[state.activeId]) state.histories[state.activeId] = [];
  if (payload.type === "message") state.histories[state.activeId].push(payload);
  renderMessage(payload);
  if (payload.type === "message") {
    const item = activeConversation();
    item.preview = `${payload.username}: ${payload.message}`;
    item.time = "Now";
    renderList($("searchInput").value);
  }
}
function connect() {
  window.clearTimeout(state.reconnectTimer);
  if (state.socket) {
    state.socket.onclose = null;
    state.socket.close();
  }
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${protocol}//${location.host}/ws/${encodeURIComponent(state.activeId)}?username=${encodeURIComponent(state.username)}`;
  const socket = new WebSocket(url);
  state.socket = socket;
  setConnection(false);
  socket.addEventListener("open", () => {
    if (state.socket !== socket) return;
    setConnection(true);
    renderList($("searchInput").value);
  });
  socket.addEventListener("message", (event) => {
    if (state.socket !== socket) return;
    try { cacheAndRender(JSON.parse(event.data)); }
    catch { toast("A message could not be displayed."); }
  });
  socket.addEventListener("close", () => {
    if (state.socket !== socket) return;
    setConnection(false);
    $("activeStatus").textContent = "Connection lost · reconnecting…";
    state.reconnectTimer = window.setTimeout(connect, 2500);
  });
  socket.addEventListener("error", () => {
    if (state.socket === socket) setConnection(false);
  });
}
function selectConversation(id) {
  if (id === state.activeId && state.socket) return;
  state.activeId = id;
  const room = activeConversation();
  if (requestedRoom !== id) {
    const next = new URL(location.href);
    next.searchParams.set("room", id);
    history.replaceState({}, "", next);
  }
  messages.innerHTML = "";
  const historyItems = state.histories[id] || [];
  if (!historyItems.length) renderEmpty();
  else historyItems.forEach(renderMessage);
  renderList($("searchInput").value);
  renderHeader();
  if (window.innerWidth <= 650) $("sidebar").classList.remove("open");
  if (state.username) connect();
}
function sendMessage(event) {
  event?.preventDefault();
  const value = messageInput.value.trim();
  if (!value || !state.socket || state.socket.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify({ message: value }));
  messageInput.value = "";
  messageInput.focus();
}
function setName(name) {
  const clean = name.trim().slice(0, 32);
  if (!clean) return false;
  state.username = clean;
  localStorage.setItem("atharva_chat_name", clean);
  $("profileName").textContent = clean;
  $("myAvatar").textContent = initials(clean);
  return true;
}
function makeRoomId(name) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || `room-${Date.now().toString(36)}`;
}
async function copyInvite() {
  const url = new URL(location.href);
  url.searchParams.set("room", state.activeId);
  try {
    await navigator.clipboard.writeText(url.toString());
    toast("Invite link copied. Share it with someone you trust.");
  } catch {
    window.prompt("Copy this conversation invite link:", url.toString());
  }
}
function searchCurrentMessages() {
  const query = window.prompt("Search messages in this conversation:");
  if (!query || !query.trim()) return;
  const term = query.trim().toLowerCase();
  const found = (state.histories[state.activeId] || []).find((item) => item.message.toLowerCase().includes(term));
  if (!found) { toast("No matching message in this session."); return; }
  const bubbles = [...messages.querySelectorAll(".message-bubble")];
  const match = bubbles.find((node) => node.textContent.toLowerCase().includes(term));
  if (match) {
    match.scrollIntoView({ behavior: "smooth", block: "center" });
    match.classList.add("search-match");
    window.setTimeout(() => match.classList.remove("search-match"), 1800);
  }
}

$("messageForm").addEventListener("submit", sendMessage);
$("searchInput").addEventListener("input", (event) => renderList(event.target.value));
$("editNameButton").addEventListener("click", () => {
  $("nameInput").value = state.username;
  $("nameDialog").showModal();
});
$("nameForm").addEventListener("submit", (event) => {
  event.preventDefault();
  if (setName($("nameInput").value)) {
    $("nameDialog").close();
    connect();
  }
});
$("newChatButton").addEventListener("click", () => {
  $("roomNameInput").value = "";
  $("createRoomDialog").showModal();
  $("roomNameInput").focus();
});
$("createRoomForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("roomNameInput").value.trim();
  if (!name) return;
  let id = makeRoomId(name);
  if (conversations.some((item) => item.id === id)) id = `${id}-${Math.random().toString(36).slice(2, 6)}`;
  conversations.push({ id, name: name.slice(0, 40), initials: initials(name), preview: "New conversation", time: "Now" });
  $("createRoomDialog").close();
  selectConversation(id);
  copyInvite();
});
$("attachButton").addEventListener("click", () => toast("File sharing is planned for a later update."));
$("searchMessagesButton").addEventListener("click", searchCurrentMessages);
$("shareRoomButton").addEventListener("click", copyInvite);
$("copyInviteButton").addEventListener("click", copyInvite);
$("detailsButton").addEventListener("click", () => $("detailsPanel").classList.toggle("show-mobile"));
$("closeDetails").addEventListener("click", () => $("detailsPanel").classList.remove("show-mobile"));
$("openSidebar").addEventListener("click", () => $("sidebar").classList.add("open"));
$("closeSidebar").addEventListener("click", () => $("sidebar").classList.remove("open"));
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    $("searchInput").focus();
  }
  if (event.key === "Escape") {
    $("sidebar").classList.remove("open");
    $("detailsPanel").classList.remove("show-mobile");
  }
});

renderList();
renderHeader();
if (!state.username) {
  $("nameDialog").showModal();
  $("nameInput").focus();
} else {
  setName(state.username);
  connect();
}
