const conversations = [
  { id: "general", name: "General Chat", initials: "G", color: "blue", preview: "Start a conversation here", time: "Now" },
  { id: "friends", name: "Friends", initials: "F", color: "purple", preview: "A space for your friends", time: "Now" },
  { id: "project-team", name: "Project Team", initials: "P", color: "green", preview: "Discuss your latest project", time: "Now" }
];

const state = {
  username: localStorage.getItem("atharva_chat_name") || "",
  activeId: "general",
  socket: null,
  connected: false,
  histories: {},
  reconnectTimer: null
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
        <span class="chat-topline"><strong>${escapeText(item.name)}</strong><span class="chat-time">${item.time}</span></span>
        <span class="chat-preview">${escapeText(item.preview)}</span>
      </span>`;
    button.addEventListener("click", () => selectConversation(item.id));
    chatList.appendChild(button);
  });
  if (!filtered.length) {
    chatList.innerHTML = '<p class="system-message">No conversations found.</p>';
  }
}
function renderHeader() {
  const item = activeConversation();
  $("activeName").textContent = item.name;
  $("activeAvatar").textContent = item.initials;
  $("detailsName").textContent = item.name;
  $("detailsAvatar").textContent = item.initials;
  $("roomIdLabel").textContent = item.id;
  $("activeStatus").textContent = state.connected ? "Connected to this chat room" : "Connecting to chat room…";
  $("detailsConnection").textContent = state.connected ? "Connected" : "Not connected";
}
function setConnection(connected) {
  state.connected = connected;
  $("connectionIndicator").classList.toggle("connected", connected);
  $("connectionLabel").textContent = connected ? "Connected" : "Not connected";
  messageInput.disabled = !connected;
  $("sendButton").disabled = !connected;
  renderHeader();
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
  const safeName = escapeText(payload.username);
  const safeMessage = escapeText(payload.message);
  row.innerHTML = `
    ${mine ? "" : `<span class="message-avatar">${escapeText(initials(payload.username))}</span>`}
    <div class="message-content">
      ${mine ? "" : `<div class="message-author">${safeName}</div>`}
      <div class="message-bubble">${safeMessage}</div>
      <div class="message-meta">${time}${mine ? " · You" : ""}</div>
    </div>`;
  messages.appendChild(row);
  messages.scrollTop = messages.scrollHeight;
}
function connect() {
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
    try {
      const payload = JSON.parse(event.data);
      renderMessage(payload);
      if (payload.type === "message") {
        const item = activeConversation();
        item.preview = `${payload.username}: ${payload.message}`;
        item.time = "Now";
        renderList($("searchInput").value);
      }
    } catch {
      toast("Received an unreadable message.");
    }
  });
  socket.addEventListener("close", () => {
    if (state.socket !== socket) return;
    setConnection(false);
    $("activeStatus").textContent = "Disconnected. Reconnecting…";
    window.clearTimeout(state.reconnectTimer);
    state.reconnectTimer = window.setTimeout(connect, 2500);
  });
  socket.addEventListener("error", () => {
    if (state.socket === socket) setConnection(false);
  });
}
function selectConversation(id) {
  if (id === state.activeId && state.socket) return;
  state.activeId = id;
  messages.innerHTML = "";
  const history = state.histories[id] || [];
  if (!history.length) {
    messages.innerHTML = `<div class="empty-state" id="emptyState"><div class="empty-art"><div class="empty-bubble bubble-one"></div><div class="empty-bubble bubble-two"></div><span>✦</span></div><h2>Say hello in ${escapeText(activeConversation().name)}.</h2><p>Messages from people connected to this same room will appear here.</p></div>`;
  } else {
    history.forEach(renderMessage);
  }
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
  toast("More conversation types are coming soon. Use the demo rooms for now.");
});
$("attachButton").addEventListener("click", () => toast("File sharing will be added in a later phase."));
$("searchMessagesButton").addEventListener("click", () => {
  $("searchInput").focus();
  toast("Search conversation names for now.");
});
$("detailsButton").addEventListener("click", () => $("detailsPanel").classList.toggle("show-mobile"));
$("closeDetails").addEventListener("click", () => $("detailsPanel").classList.remove("show-mobile"));
$("openSidebar").addEventListener("click", () => $("sidebar").classList.add("open"));
$("closeSidebar").addEventListener("click", () => $("sidebar").classList.remove("open"));
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    $("searchInput").focus();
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
