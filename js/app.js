/* ============================================================
   App — Main Application Entry Point
   
   Responsibilities:
   - Import and initialize all modules
   - Wire up event listeners (send, enter, new chat, suggestions)
   - Orchestrate the message flow:
     user input → validate → sanitize → store → display →
     typing indicator → generateResponse → display → store
   - Enforce input safety (length limits, validation)
   - Manage conversation switching
   ============================================================ */

import { ChatManager, CONFIG } from './chat-manager.js';
import { UIController } from './ui-controller.js';

class App {
  constructor() {
    /** @type {ChatManager} */
    this.chatManager = new ChatManager();

    /** @type {UIController} */
    this.ui = new UIController();

    /** @type {boolean} Prevents sending while AI is responding */
    this.isProcessing = false;

    // Boot up
    this._init();
  }

  /* ── Initialization ───────────────────────────────────── */

  /**
   * Initializes the app: restores state, binds events, renders UI.
   * @private
   */
  _init() {
    try {
      this._restoreState();
      this._bindEvents();
      this.ui.focusInput();
      console.log('🚀 ChatBot initialized successfully');
    } catch (error) {
      console.error('Failed to initialize ChatBot:', error);
      // Graceful fallback — show welcome screen even on init failure
      this.chatManager.createConversation();
      this.ui.showWelcomeScreen();
    }
  }

  /**
   * Restores saved state from localStorage or creates a fresh conversation.
   * @private
   */
  _restoreState() {
    const conversations = this.chatManager.getAllConversations();

    if (conversations.length > 0 && this.chatManager.getActiveConversation()) {
      const messages = this.chatManager.getVisibleMessages();
      this.ui.renderAllMessages(messages);
    } else {
      this.chatManager.createConversation();
      this.ui.showWelcomeScreen();
    }

    this._updateSidebar();
  }

  /* ── Event Binding ────────────────────────────────────── */

  /**
   * Binds all user interaction event listeners.
   * @private
   */
  _bindEvents() {
    // Send button click
    this.ui.elements.sendBtn.addEventListener('click', () => {
      this._handleSend();
    });

    // Input: Enter to send, Shift+Enter for new line
    this.ui.elements.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._handleSend();
      }
    });

    // File Attachment Listeners
    this.ui.elements.fileUpload.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        this.ui.showFileIndicator(file.name);
      }
    });

    this.ui.elements.removeFileBtn.addEventListener('click', () => {
      this.ui.hideFileIndicator();
    });

    // Character counter — update on every input
    this.ui.elements.messageInput.addEventListener('input', () => {
      const length = this.ui.elements.messageInput.value.length;
      this.ui.updateCharCounter(length, CONFIG.MAX_MESSAGE_LENGTH);
    });

    // New Chat button
    this.ui.elements.newChatBtn.addEventListener('click', () => {
      this._handleNewChat();
    });

    // Suggestion cards
    const suggestionCards = document.querySelectorAll('.suggestion-card');
    suggestionCards.forEach(card => {
      card.addEventListener('click', () => {
        const prompt = card.dataset.prompt;
        if (prompt) {
          this.ui.setInputValue(prompt);
          this._handleSend();
        }
      });
    });

    // Conversation list clicks (event delegation)
    this.ui.elements.conversationList.addEventListener('click', (e) => {
      const deleteBtn = e.target.closest('.delete-conv-btn');
      const item = e.target.closest('.conversation-item');

      if (deleteBtn && item && item.dataset.conversationId) {
        e.stopPropagation();
        this._handleConversationDelete(item.dataset.conversationId);
        return;
      }

      if (item && item.dataset.conversationId) {
        this._handleConversationSwitch(item.dataset.conversationId);
      }
    });

    // Keyboard shortcut: Ctrl+Shift+N for new chat
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'N') {
        e.preventDefault();
        this._handleNewChat();
      }
    });
  }

  /* ── Core Message Flow ────────────────────────────────── */

  /**
   * ============================================================
   * LAYER 1: INPUT LAYER
   * Responsibilities:
   * - Handle user input
   * - Trigger validation (empty, max length)
   * - Manage session state flow
   * ============================================================
   *
   * Handles the send action with full validation pipeline.
   *
   * @private
   */
  async _handleSend() {
    // Guard: don't send if already processing
    if (this.isProcessing) return;

    const rawInput = this.ui.getInputValue();
    const file = this.ui.getFile();

    // If there's no text and no file, abort
    if (!rawInput.trim() && !file) return;

    // We only validate text input if there's no file
    // If there is a file, an empty text input is acceptable ("Summarize this")
    let content = '';
    if (rawInput.trim() || !file) {
      const validation = this.chatManager.validateInput(rawInput);
      if (!validation.valid) {
        if (validation.error && rawInput.length > 0) {
          this.ui.showInputError(validation.error);
        }
        return;
      }
      content = this.chatManager.sanitizeInput(rawInput);
      if (!content && !file) return;
    }

    this.isProcessing = true;
    
    // Disable input while processing
    this._setInputState(false);

    try {
      // 1. Determine what to display to the user in the UI
      let displayContent = content;
      if (file) {
         displayContent = content ? `[Attached: ${file.name}]\n${content}` : `[Attached: ${file.name}]\nPlease analyze this document.`;
      }

      // 2. Add user message to data store
      const userMessage = this.chatManager.addMessage('user', displayContent);
      this.ui.renderMessage(userMessage);
      this._updateSidebar();

      // 3. Show typing indicator (we'll keep it active during upload + inference)
      this.ui.showTypingIndicator();

      // 4. Handle file upload extraction if a file exists
      let fileContext = null;
      if (file) {
        const formData = new FormData();
        formData.append('document', file);
        
        try {
          const uploadRes = await fetch('http://localhost:5000/upload', {
            method: 'POST',
            body: formData
          });
          
          if (!uploadRes.ok) {
            const errData = await uploadRes.json();
            throw new Error(errData.error || 'Failed to parse file.');
          }
          
          const data = await uploadRes.json();
          fileContext = data.text;
          this.ui.hideFileIndicator();
        } catch (uploadError) {
          throw new Error(`Upload Failed: ${uploadError.message}`);
        }
      }

      // 5. Get base context
      let context = this.chatManager.getContextForAI();

      if (fileContext) {
        const lastUserMessage = context.pop();
        context.push({ role: "system", content: "Attached file content:\n" + fileContext });
        context.push(lastUserMessage);
      }

      // 6. Get AI response from Backend directly
      const response = await fetch('http://localhost:5000/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: context })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to get AI response');
      }

      const responseData = await response.json();
      const aiText = responseData.reply;
      const mode = responseData.mode || 'chat';
      const fileType = responseData.fileType || null;

      // 7. Hide typing indicator
      this.ui.hideTypingIndicator();

      // 9. Add assistant message to data store
      const assistantMessage = this.chatManager.addMessage('assistant', aiText, { mode, fileType });
      
      this.ui.renderMessage(assistantMessage);

    } catch (error) {
      console.error('Error generating response:', error);
      this.ui.hideTypingIndicator();

      // Show user-friendly error
      const errorMessage = this.chatManager.addMessage(
        'assistant',
        `⚠️ **Error**\n\n${error.message || 'I encountered an unexpected error. Please try again.'}`
      );
      this.ui.renderMessage(errorMessage);
    } finally {
      this.isProcessing = false;
      this._setInputState(true);
      this.ui.focusInput();
      this.ui.updateCharCounter(0, CONFIG.MAX_MESSAGE_LENGTH);
    }
  }

  /* ── Conversation Management ──────────────────────────── */

  /**
   * Creates a new chat conversation.
   * @private
   */
  _handleNewChat() {
    this.chatManager.createConversation();
    this.ui.clearMessages();
    this.ui.showWelcomeScreen();
    this._updateSidebar();
    this.ui.closeSidebar();
    this.ui.focusInput();
    this.ui.updateCharCounter(0, CONFIG.MAX_MESSAGE_LENGTH);
  }

  /**
   * Switches to a different conversation.
   * @param {string} conversationId
   * @private
   */
  _handleConversationSwitch(conversationId) {
    const activeConv = this.chatManager.getActiveConversation();
    if (activeConv && activeConv.id === conversationId) return;

    const conversation = this.chatManager.setActiveConversation(conversationId);
    if (!conversation) return;

    const messages = this.chatManager.getVisibleMessages();
    this.ui.renderAllMessages(messages);
    this._updateSidebar();
    this.ui.closeSidebar();
    this.ui.focusInput();
  }

  /**
   * Deletes a conversation.
   * @param {string} conversationId
   * @private
   */
  _handleConversationDelete(conversationId) {
    if (confirm("Are you sure you want to delete this chat?")) {
      this.chatManager.deleteConversation(conversationId);
      
      const messages = this.chatManager.getVisibleMessages();
      if (messages.length === 0) {
        this.ui.clearMessages();
        this.ui.showWelcomeScreen();
      } else {
        this.ui.renderAllMessages(messages);
      }
      
      this._updateSidebar();
      this.ui.focusInput();
    }
  }

  /**
   * Updates the sidebar conversation list.
   * @private
   */
  _updateSidebar() {
    const conversations = this.chatManager.getAllConversations();
    const activeConv = this.chatManager.getActiveConversation();
    this.ui.renderConversationList(conversations, activeConv?.id);
  }

  /* ── Helpers ──────────────────────────────────────────── */

  /**
   * Enables or disables the input field and send button.
   * @param {boolean} enabled
   * @private
   */
  _setInputState(enabled) {
    this.ui.elements.messageInput.disabled = !enabled;
    this.ui.elements.sendBtn.disabled = !enabled;

    if (!enabled) {
      this.ui.elements.messageInput.placeholder = 'ChatBot is thinking...';
    } else {
      this.ui.elements.messageInput.placeholder = 'Send a message...';
    }
  }
}

/* ── Bootstrap ──────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
  try {
    window.chatApp = new App();
  } catch (error) {
    console.error('Critical: Failed to start ChatBot', error);
    document.body.innerHTML = '<div style="color:#ececec;text-align:center;padding:40px;font-family:sans-serif;"><h2>ChatBot failed to load</h2><p>Please refresh the page or clear your browser data.</p></div>';
  }
});
