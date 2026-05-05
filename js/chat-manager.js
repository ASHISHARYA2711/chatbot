/* ============================================================
   ChatManager — Conversation History & Message Management
   
   Responsibilities:
   - Store and manage messages (user / assistant / system)
   - Maintain conversation history in memory
   - Persist conversations to localStorage
   - Support multiple conversations
   - Validate and sanitize user input
   - Provide context-windowed history for AI engine
   ============================================================ */

/* ── Configuration ──────────────────────────────────────── */

/**
 * Global configuration for message handling.
 * Centralized here so it's easy to adjust.
 */
const CONFIG = Object.freeze({
  /** Maximum characters allowed per user message */
  MAX_MESSAGE_LENGTH: 500,

  /** Number of recent messages (user + assistant) to send to AI engine.
   *  System prompt is always included on top of this window. */
  CONTEXT_WINDOW_SIZE: 10,

  /** Maximum conversations stored in localStorage */
  MAX_CONVERSATIONS: 50,

  /** Maximum title length for sidebar display */
  MAX_TITLE_LENGTH: 30,

  /** localStorage key */
  STORAGE_KEY: 'chatbot_conversations',
});

/**
 * Generates a unique ID for messages and conversations.
 * @param {string} prefix - ID prefix (e.g., 'msg', 'conv')
 * @returns {string} Unique ID string
 */
function generateId(prefix = 'msg') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * The system prompt that governs AI behavior.
 * Always prepended as messages[0] in every conversation.
 *
 * This prompt is CRITICAL — it controls tone, structure, safety,
 * and formatting of every AI response.
 */
const SYSTEM_PROMPT = `You are an advanced AI assistant similar to ChatGPT.

* Provide clear, structured, and accurate answers
* Use step-by-step explanations when needed
* Use bullet points where helpful
* Keep responses concise but informative
* Maintain professional tone
* Do not fabricate information`;

/**
 * @typedef {Object} Message
 * @property {string}  id        - Unique message identifier
 * @property {'user'|'assistant'|'system'} role - Message role
 * @property {string}  content   - Message text content
 * @property {number}  timestamp - Unix timestamp (ms)
 */

/**
 * @typedef {Object} Conversation
 * @property {string}    id        - Unique conversation identifier
 * @property {string}    title     - Conversation title (from first user message)
 * @property {Message[]} messages  - Array of messages
 * @property {number}    createdAt - Creation timestamp (ms)
 * @property {number}    updatedAt - Last update timestamp (ms)
 */

/**
 * @typedef {Object} ValidationResult
 * @property {boolean} valid   - Whether the input passed validation
 * @property {string}  [error] - Error message if validation failed
 */

class ChatManager {
  /**
   * @param {string} [storageKey] - localStorage key for persistence
   */
  constructor(storageKey = CONFIG.STORAGE_KEY) {
    /** @type {string} */
    this.storageKey = storageKey;

    /** @type {Conversation[]} */
    this.conversations = [];

    /** @type {Conversation|null} */
    this.activeConversation = null;

    // Load saved conversations from localStorage
    this._loadFromStorage();
  }

  /* ============================================================
     LAYER 1: INPUT LAYER (Validation & Sanitization)
     Responsibilities:
     - Handle user input
     - Validate input (empty, max length 500)
     ============================================================ */

  /**
   * Validates user input before it enters the message pipeline.
   * Checks for: empty input, excessive length, and suspicious patterns.
   *
   * @param {string} input - Raw user input
   * @returns {ValidationResult} Validation result with error message if invalid
   */
  validateInput(input) {
    // Prevent empty input
    if (!input || input.trim().length === 0) {
      return { valid: false, error: 'Message cannot be empty.' };
    }

    // Limit message length (max 500 characters)
    if (input.length > CONFIG.MAX_MESSAGE_LENGTH) {
      return {
        valid: false,
        error: `Message too long (${input.length}/${CONFIG.MAX_MESSAGE_LENGTH} characters). Please shorten your message.`,
      };
    }

    // Block messages that are only special characters / gibberish
    const meaningfulChars = input.replace(/[^a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u4E00-\u9FFF]/g, '');
    if (meaningfulChars.length === 0 && input.trim().length > 3) {
      return { valid: false, error: 'Please enter a meaningful message.' };
    }

    return { valid: true };
  }

  /**
   * Sanitizes user input by stripping potentially dangerous content.
   * This runs AFTER validation, on content that will be stored.
   *
   * @param {string} input - Validated user input
   * @returns {string} Sanitized input
   */
  sanitizeInput(input) {
    let sanitized = input.trim();

    // Strip HTML tags to prevent injection
    sanitized = sanitized.replace(/<[^>]*>/g, '');

    // Collapse excessive whitespace (keep single newlines for formatting)
    sanitized = sanitized.replace(/[ \t]+/g, ' ');
    sanitized = sanitized.replace(/\n{3,}/g, '\n\n');

    return sanitized;
  }

  /* ============================================================
     LAYER 3: CONTEXT & MEMORY LAYER (Conversation Management)
     Responsibilities:
     - Maintain conversation history
     - Keep only last 5–10 messages for processing
     - Always include system prompt
     ============================================================ */

  /**
   * Creates a new conversation and sets it as active.
   * @returns {Conversation} The newly created conversation
   */
  createConversation() {
    const conversation = {
      id: generateId('conv'),
      title: 'New Chat',
      messages: [
        {
          id: generateId('msg'),
          role: 'system',
          content: SYSTEM_PROMPT,
          timestamp: Date.now(),
        },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.conversations.unshift(conversation);
    this.activeConversation = conversation;

    // Enforce conversation limit — remove oldest if exceeded
    if (this.conversations.length > CONFIG.MAX_CONVERSATIONS) {
      this.conversations = this.conversations.slice(0, CONFIG.MAX_CONVERSATIONS);
    }

    this._saveToStorage();
    return conversation;
  }

  /**
   * Sets a conversation as the active one by its ID.
   * @param {string} conversationId
   * @returns {Conversation|null}
   */
  setActiveConversation(conversationId) {
    const conversation = this.conversations.find(c => c.id === conversationId);
    if (conversation) {
      this.activeConversation = conversation;
      return conversation;
    }
    return null;
  }

  /**
   * Deletes a conversation by ID.
   * @param {string} conversationId
   */
  deleteConversation(conversationId) {
    this.conversations = this.conversations.filter(c => c.id !== conversationId);

    // If we deleted the active conversation, reset
    if (this.activeConversation?.id === conversationId) {
      this.activeConversation = this.conversations[0] || null;
    }

    this._saveToStorage();
  }

  /**
   * Returns all conversations (sorted by most recent).
   * @returns {Conversation[]}
   */
  getAllConversations() {
    return this.conversations;
  }

  /**
   * Returns the currently active conversation.
   * @returns {Conversation|null}
   */
  getActiveConversation() {
    return this.activeConversation;
  }

  /* ── Message Management ───────────────────────────────── */

  /**
   * Adds a message to the active conversation.
   * For user messages, input should already be validated and sanitized
   * before calling this method.
   *
   * @param {'user'|'assistant'} role - Message role
   * @param {string} content - Message text
   * @returns {Message} The created message
   */
  addMessage(role, content, metadata = {}) {
    if (!this.activeConversation) {
      this.createConversation();
    }

    const message = {
      id: generateId('msg'),
      role,
      content,
      timestamp: Date.now(),
      ...metadata
    };

    this.activeConversation.messages.push(message);
    this.activeConversation.updatedAt = Date.now();

    // Auto-title from first user message
    if (role === 'user' && this._getUserMessages().length === 1) {
      this.activeConversation.title = this._generateTitle(content);
    }

    this._saveToStorage();
    return message;
  }

  /**
   * Returns all messages in the active conversation (excluding system).
   * @returns {Message[]}
   */
  getVisibleMessages() {
    if (!this.activeConversation) return [];
    return this.activeConversation.messages.filter(m => m.role !== 'system');
  }

  /**
   * Returns the full message history including system prompt.
   * Used when generating AI responses.
   * @returns {Message[]}
   */
  getFullHistory() {
    if (!this.activeConversation) return [];
    return [...this.activeConversation.messages];
  }

  /**
   * Returns a WINDOWED context for the AI engine.
   * Always includes:
   *   1. The system prompt (messages[0])
   *   2. The last N user/assistant messages (configurable via CONTEXT_WINDOW_SIZE)
   *
   * This prevents sending the entire conversation history to the AI,
   * which improves performance and keeps responses focused.
   *
   * When connecting a real API later, this windowed context is what
   * you'd send as the `messages` array to the API endpoint.
   *
   * @returns {Array<{role: string, content: string}>}
   */
  getContextForAI() {
    if (!this.activeConversation) return [];

    const allMessages = this.activeConversation.messages;

    // Always include system prompt
    const systemMessage = allMessages[0];
    const contextMessages = [{ role: systemMessage.role, content: systemMessage.content }];

    // Get the last N non-system messages
    const recentMessages = allMessages
      .filter(m => m.role !== 'system')
      .slice(-CONFIG.CONTEXT_WINDOW_SIZE);

    // Append windowed context
    for (const msg of recentMessages) {
      contextMessages.push({ role: msg.role, content: msg.content });
    }

    return contextMessages;
  }

  /**
   * Checks if the active conversation has any user/assistant messages.
   * @returns {boolean}
   */
  hasMessages() {
    return this.getVisibleMessages().length > 0;
  }

  /* ── Private Helpers ──────────────────────────────────── */

  /**
   * Returns only user messages from the active conversation.
   * @returns {Message[]}
   * @private
   */
  _getUserMessages() {
    if (!this.activeConversation) return [];
    return this.activeConversation.messages.filter(m => m.role === 'user');
  }

  /**
   * Generates a short title from the first user message.
   * @param {string} content - First user message
   * @returns {string} Truncated title
   * @private
   */
  _generateTitle(content) {
    const cleaned = content.replace(/\n/g, ' ').trim();
    if (cleaned.length <= CONFIG.MAX_TITLE_LENGTH) return cleaned;
    return cleaned.slice(0, CONFIG.MAX_TITLE_LENGTH).trim() + '…';
  }

  /**
   * Saves all conversations to localStorage.
   * @private
   */
  _saveToStorage() {
    try {
      const data = {
        conversations: this.conversations,
        activeConversationId: this.activeConversation?.id || null,
      };
      const serialized = JSON.stringify(data);

      // Guard against localStorage quota exceeded
      localStorage.setItem(this.storageKey, serialized);
    } catch (error) {
      if (error.name === 'QuotaExceededError') {
        console.warn('ChatManager: localStorage quota exceeded. Trimming old conversations.');
        // Remove oldest conversations and retry
        this.conversations = this.conversations.slice(0, Math.floor(this.conversations.length / 2));
        try {
          localStorage.setItem(this.storageKey, JSON.stringify({
            conversations: this.conversations,
            activeConversationId: this.activeConversation?.id || null,
          }));
        } catch (retryError) {
          console.error('ChatManager: Failed to save even after trimming', retryError);
        }
      } else {
        console.warn('ChatManager: Failed to save to localStorage', error);
      }
    }
  }

  /**
   * Loads conversations from localStorage.
   * @private
   */
  _loadFromStorage() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;

      const data = JSON.parse(raw);
      if (data.conversations && Array.isArray(data.conversations)) {
        this.conversations = data.conversations;

        // Restore active conversation
        if (data.activeConversationId) {
          this.activeConversation =
            this.conversations.find(c => c.id === data.activeConversationId) || null;
        }
      }
    } catch (error) {
      console.warn('ChatManager: Failed to load from localStorage. Resetting.', error);
      // Corrupted data — reset gracefully
      this.conversations = [];
      this.activeConversation = null;
      localStorage.removeItem(this.storageKey);
    }
  }

  /**
   * Clears all saved data (conversations + localStorage).
   */
  clearAll() {
    this.conversations = [];
    this.activeConversation = null;
    localStorage.removeItem(this.storageKey);
  }
}

export { ChatManager, SYSTEM_PROMPT, CONFIG };
