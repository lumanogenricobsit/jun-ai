
const API_URL =
  "https://jun-ai-backend.enrico-lumanog1970.workers.dev/";

const STORAGE_KEY = "junai_chat_history_v1";
const MAX_HISTORY = 100;

const form = document.getElementById("chat-form");
const input = document.getElementById("user-input");
const conversation = document.getElementById("conversation");
const clearButton = document.getElementById("clear-chat");

const sidebar = document.getElementById("sidebar");
const openSidebarButton = document.getElementById("open-sidebar");
const closeSidebarButton = document.getElementById("close-sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const newChatButton = document.getElementById("new-chat");
const historyList = document.getElementById("history-list");

let chats = [];
let activeChatId = null;
let isBusy = false;

// Create unique chat ID.
function createChatId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return Date.now().toString(36) +
    Math.random().toString(36).slice(2);
}

// Get active chat.
function getActiveChat() {
  return chats.find(chat => chat.id === activeChatId);
}

// Save chat history.
function saveHistory() {
  try {
    chats = chats.slice(0, MAX_HISTORY);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        chats: chats
      })
    );
  } catch (error) {
    console.error("Could not save chat history:", error);
  }
}

// Create new conversation.
function createChat() {
  const chat = {
    id: createChatId(),
    title: "New chat",
    messages: [],
    updatedAt: Date.now()
  };

  chats.unshift(chat);
  activeChatId = chat.id;

  saveHistory();
  renderConversation();
  renderHistory();
  closeSidebar();

  input.value = "";
  input.focus();

  return chat;
}

// Sidebar controls.
function openSidebar() {
  sidebar.classList.add("active");
  sidebarOverlay.classList.add("active");
}

function closeSidebar() {
  sidebar.classList.remove("active");
  sidebarOverlay.classList.remove("active");
}

openSidebarButton.addEventListener("click", openSidebar);
closeSidebarButton.addEventListener("click", closeSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeSidebar();
  }
});

// Safe Markdown formatter.
function formatAIResponse(text) {
  const fragment = document.createDocumentFragment();
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");

  let list = null;
  let codeBlock = null;
  let codeLines = [];
  let nextNumber = 1;

  function inlineFormat(value, parent) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(value)) !== null) {
      parent.appendChild(
        document.createTextNode(value.slice(lastIndex, match.index))
      );

      const token = match[0];

      const element = document.createElement(
        token.startsWith("`")
          ? "code"
          : token.startsWith("**")
          ? "strong"
          : "em"
      );

      element.textContent = token.startsWith("**")
        ? token.slice(2, -2)
        : token.slice(1, -1);

      parent.appendChild(element);
      lastIndex = pattern.lastIndex;
    }

    parent.appendChild(
      document.createTextNode(value.slice(lastIndex))
    );
  }

  function closeList() {
    if (list) {
      fragment.appendChild(list);
      list = null;
    }
  }

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      closeList();

      if (!codeBlock) {
        codeBlock = document.createElement("pre");
        codeLines = [];
      } else {
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        codeBlock.appendChild(code);
        fragment.appendChild(codeBlock);
        codeBlock = null;
      }

      continue;
    }

    if (codeBlock) {
      codeLines.push(line);
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.+)$/);

    if (heading) {
      closeList();

      const element = document.createElement(
        heading[1].length === 1 ? "h3" : "h4"
      );

      inlineFormat(heading[2], element);
      fragment.appendChild(element);

    } else if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";

      if (!list || list.tagName.toLowerCase() !== type) {
        closeList();
        list = document.createElement(type);
      }

      const item = document.createElement("li");

      if (numbered) {
        const number = Number(numbered[1]);
        item.value = number;
        inlineFormat(numbered[2], item);
        nextNumber = number + 1;
      } else {
        inlineFormat(bullet[1], item);
      }

      list.appendChild(item);

    } else {
      closeList();

      if (line.trim()) {
        const paragraph = document.createElement("p");
        inlineFormat(line, paragraph);
        fragment.appendChild(paragraph);
      }
    }
  }

  closeList();

  if (codeBlock) {
    const code = document.createElement("code");
    code.textContent = codeLines.join("\n");
    codeBlock.appendChild(code);
    fragment.appendChild(codeBlock);
  }

  return fragment;
}

// Copy AI answer.
async function copyAnswer(text, button) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const temporaryInput = document.createElement("textarea");
      temporaryInput.value = text;
      temporaryInput.style.position = "fixed";
      temporaryInput.style.opacity = "0";

      document.body.appendChild(temporaryInput);
      temporaryInput.select();

      const copied = document.execCommand("copy");
      temporaryInput.remove();

      if (!copied) {
        throw new Error("Copy command failed.");
      }
    }

    button.textContent = "✓ Copied!";
    button.classList.add("copied");

    setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("copied");
    }, 2000);

  } catch (error) {
    console.error("Copy failed:", error);
    button.textContent = "Copy failed";

    setTimeout(() => {
      button.textContent = "Copy";
    }, 2000);
  }
}

// Display user message.
function addUserMessage(text, shouldSave = true, messageIndex = null) {
  const message = document.createElement("div");
  message.className = "user-message";

  const textElement = document.createElement("span");
  textElement.className = "user-message-text";
  textElement.textContent = text;

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "message-action-button edit-button";
  editButton.textContent = "✎ Edit";
  editButton.disabled = isBusy;

  editButton.addEventListener("click", () => {
    if (messageIndex !== null) {
      editUserMessage(messageIndex);
    }
  });

  message.append(textElement, editButton);
  conversation.appendChild(message);

  if (shouldSave) {
    const chat = getActiveChat();

    if (chat) {
      chat.messages.push({
        role: "user",
        text: text
      });

      if (chat.messages.length === 1) {
        chat.title = text.length > 35
          ? text.slice(0, 35) + "..."
          : text;
      }

      chat.updatedAt = Date.now();
      messageIndex = chat.messages.length - 1;

      saveHistory();
      renderHistory();
    }
  }

  conversation.scrollTop = conversation.scrollHeight;
}

// Display assistant message and actions.
function addAssistantMessage(
  text,
  shouldSave = true,
  feedback = null,
  messageIndex = null,
  canRegenerate = false
) {
  const message = document.createElement("div");
  message.className = "message assistant-message";

  const avatar = document.createElement("div");
  avatar.className = "mini-avatar";
  avatar.textContent = "J";

  const wrap = document.createElement("div");
  wrap.className = "bubble-wrap";

  const sender = document.createElement("span");
  sender.className = "sender";
  sender.textContent = "Jun.Ai";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.appendChild(formatAIResponse(text));

  const actions = document.createElement("div");
  actions.className = "message-actions";

  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "message-action-button copy-button";
  copyButton.textContent = "Copy";

  copyButton.addEventListener("click", () => {
    copyAnswer(text, copyButton);
  });

  actions.appendChild(copyButton);

  if (canRegenerate) {
    const regenerateButton = document.createElement("button");
    regenerateButton.type = "button";
    regenerateButton.className = "message-action-button";
    regenerateButton.textContent = "↻ Regenerate";
    regenerateButton.disabled = isBusy;

    regenerateButton.addEventListener("click", () => {
      regenerateLastResponse();
    });

    actions.appendChild(regenerateButton);
  }

  const likeButton = document.createElement("button");
  likeButton.type = "button";
  likeButton.className = "message-action-button";
  likeButton.textContent = "👍";
  likeButton.title = "Helpful";

  if (feedback === "like") {
    likeButton.classList.add("selected");
  }

  likeButton.addEventListener("click", () => {
    setAssistantFeedback(messageIndex, "like");
  });

  const dislikeButton = document.createElement("button");
  dislikeButton.type = "button";
  dislikeButton.className = "message-action-button";
  dislikeButton.textContent = "👎";
  dislikeButton.title = "Not helpful";

  if (feedback === "dislike") {
    dislikeButton.classList.add("selected");
  }

  dislikeButton.addEventListener("click", () => {
    setAssistantFeedback(messageIndex, "dislike");
  });

  actions.append(likeButton, dislikeButton);

  wrap.append(sender, bubble, actions);
  message.append(avatar, wrap);
  conversation.appendChild(message);

  if (shouldSave) {
    const chat = getActiveChat();

    if (chat) {
      chat.messages.push({
        role: "assistant",
        text: text,
        feedback: null
      });

      chat.updatedAt = Date.now();

      saveHistory();
      renderHistory();
    }
  }

  conversation.scrollTop = conversation.scrollHeight;
}

// Edit a user message.
async function editUserMessage(messageIndex) {
  if (isBusy) return;

  const chat = getActiveChat();

  if (!chat) return;

  const originalMessage = chat.messages[messageIndex];

  if (!originalMessage || originalMessage.role !== "user") {
    return;
  }

  const updatedText = prompt(
    "Edit your message:",
    originalMessage.text
  );

  if (updatedText === null) return;

  const newText = updatedText.trim();

  if (!newText || newText === originalMessage.text) {
    return;
  }

  chat.messages.splice(messageIndex);

  if (messageIndex === 0) {
    chat.title = newText.length > 35
      ? newText.slice(0, 35) + "..."
      : newText;
  }

  chat.updatedAt = Date.now();

  saveHistory();
  renderConversation();
  renderHistory();

  addUserMessage(newText);

  await sendMessage(newText);
}

// Regenerate last AI response.
async function regenerateLastResponse() {
  if (isBusy) return;

  const chat = getActiveChat();

  if (!chat || chat.messages.length < 2) return;

  let assistantIndex = -1;

  for (let i = chat.messages.length - 1; i >= 0; i--) {
    if (chat.messages[i].role === "assistant") {
      assistantIndex = i;
      break;
    }
  }

  if (assistantIndex === -1) return;

  let userIndex = -1;

  for (let i = assistantIndex - 1; i >= 0; i--) {
    if (chat.messages[i].role === "user") {
      userIndex = i;
      break;
    }
  }

  if (userIndex === -1) return;

  const originalQuestion = chat.messages[userIndex].text;

  chat.messages.splice(assistantIndex);

  chat.updatedAt = Date.now();

  saveHistory();
  renderConversation();
  renderHistory();

  await sendMessage(originalQuestion);
}

// Save Like or Dislike.
function setAssistantFeedback(messageIndex, feedback) {
  if (isBusy) return;

  const chat = getActiveChat();

  if (!chat) return;

  const message = chat.messages[messageIndex];

  if (!message || message.role !== "assistant") {
    return;
  }

  message.feedback =
    message.feedback === feedback ? null : feedback;

  chat.updatedAt = Date.now();

  saveHistory();
  renderConversation();
  renderHistory();
}

// Render current conversation.
function renderConversation() {
  conversation.replaceChildren();

  const chat = getActiveChat();

  if (!chat || chat.messages.length === 0) {
    addAssistantMessage(
      "Hello! Welcome to Jun.Ai. I'm ready to help you explore ideas, understand topics, and get creative. What would you like to talk about?",
      false
    );

    return;
  }

  let lastAssistantIndex = -1;

  chat.messages.forEach((message, index) => {
    if (message.role === "assistant") {
      lastAssistantIndex = index;
    }
  });

  chat.messages.forEach((message, index) => {
    if (message.role === "user") {
      addUserMessage(message.text, false, index);
    } else {
      addAssistantMessage(
        message.text,
        false,
        message.feedback || null,
        index,
        index === lastAssistantIndex
      );
    }
  });

  conversation.scrollTop = conversation.scrollHeight;
}

// Render chat history.
function renderHistory() {
  historyList.replaceChildren();

  if (chats.length === 0) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";

    historyList.appendChild(empty);
    return;
  }

  const sortedChats = [...chats].sort(
    (a, b) => b.updatedAt - a.updatedAt
  );

  sortedChats.forEach(chat => {
    const row = document.createElement("div");
    row.className = "history-entry";
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.gap = "4px";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "history-item";

    if (chat.id === activeChatId) {
      openButton.classList.add("active");
    }

    openButton.style.flex = "1";
    openButton.style.width = "auto";

    const icon = document.createElement("span");
    icon.textContent = "▤";

    const title = document.createElement("span");
    title.className = "history-item-title";
    title.textContent = chat.title || "New chat";

    openButton.append(icon, title);

    openButton.addEventListener("click", () => {
      if (isBusy) return;

      activeChatId = chat.id;

      renderConversation();
      renderHistory();
      closeSidebar();
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "history-delete";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete conversation";
    deleteButton.setAttribute("aria-label", "Delete conversation");

    deleteButton.addEventListener("click", event => {
      event.stopPropagation();

      if (isBusy) return;

      const confirmed = confirm(
        "Delete this conversation?"
      );

      if (!confirmed) return;

      chats = chats.filter(item => item.id !== chat.id);

      if (activeChatId === chat.id) {
        activeChatId = chats.length > 0
          ? chats[0].id
          : null;
      }

      if (!activeChatId) {
        createChat();
      } else {
        saveHistory();
        renderConversation();
        renderHistory();
      }
    });

    row.append(openButton, deleteButton);
    historyList.appendChild(row);
  });
}

// Load history and migrate old format.
function loadHistory() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved) {
      const parsed = JSON.parse(saved);

      if (parsed && Array.isArray(parsed.chats)) {
        chats = parsed.chats
          .filter(chat =>
            chat &&
            typeof chat.id === "string" &&
            Array.isArray(chat.messages)
          )
          .map(chat => ({
            id: chat.id,
            title: chat.title || "New chat",
            updatedAt: Number(chat.updatedAt) || Date.now(),
            messages: chat.messages.filter(message =>
              message &&
              (message.role === "user" ||
               message.role === "assistant") &&
              typeof message.text === "string"
            )
          }))
          .slice(0, MAX_HISTORY);

      } else if (Array.isArray(parsed)) {
        const oldMessages = parsed.filter(message =>
          message &&
          (message.role === "user" ||
           message.role === "assistant") &&
          typeof message.text === "string"
        );

        if (oldMessages.length > 0) {
          const firstUserMessage = oldMessages.find(
            message => message.role === "user"
          );

          chats = [{
            id: createChatId(),
            title: firstUserMessage
              ? firstUserMessage.text.slice(0, 35)
              : "Previous conversation",
            messages: oldMessages,
            updatedAt: Date.now()
          }];
        }
      }
    }

  } catch (error) {
    console.error("Could not load chat history:", error);
    chats = [];
  }

  if (chats.length > 0) {
    activeChatId = chats[0].id;
  } else {
    const chat = {
      id: createChatId(),
      title: "New chat",
      messages: [],
      updatedAt: Date.now()
    };

    chats = [chat];
    activeChatId = chat.id;
    saveHistory();
  }

  renderConversation();
  renderHistory();
}

// Send message to AI backend.
async function sendMessage(text) {
  if (isBusy) return;

  isBusy = true;

  const submitButton = form.querySelector(
    'button[type="submit"]'
  );

  if (submitButton) submitButton.disabled = true;

  input.disabled = true;

  const loading = document.createElement("div");
  loading.className = "message assistant-message";
  loading.textContent = "Jun.Ai is thinking...";

  conversation.appendChild(loading);
  conversation.scrollTop = conversation.scrollHeight;

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: text
      })
    });

    const data = await response.json();

    loading.remove();

    if (!response.ok) {
      throw new Error(data.error || "AI request failed.");
    }

    if (!data.reply) {
      throw new Error("No response received from Jun.Ai.");
    }

    addAssistantMessage(data.reply);

  } catch (error) {
    loading.remove();

    console.error("Jun.Ai connection error:", error);

    addAssistantMessage(
      "Sorry! I couldn't connect to Jun.Ai right now. Please try again. Error: " +
      error.message
    );

  } finally {
    isBusy = false;

    if (submitButton) submitButton.disabled = false;

    input.disabled = false;
    input.focus();

    renderConversation();
  }
}

// Submit new message.
form.addEventListener("submit", async event => {
  event.preventDefault();

  const text = input.value.trim();

  if (!text || isBusy) return;

  if (!getActiveChat()) {
    createChat();
  }

  addUserMessage(text);
  input.value = "";

  await sendMessage(text);
});

// New chat.
newChatButton.addEventListener("click", () => {
  if (isBusy) return;
  createChat();
});

// Suggestion buttons.
document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    if (isBusy) return;

    input.value = button.textContent.trim();
    input.focus();
  });
});

// Clear current conversation.
clearButton.addEventListener("click", () => {
  if (isBusy) return;

  const chat = getActiveChat();

  if (!chat) return;

  chat.messages = [];
  chat.title = "New chat";
  chat.updatedAt = Date.now();

  saveHistory();
  renderConversation();
  renderHistory();

  input.value = "";
  input.focus();
});

// Start Jun