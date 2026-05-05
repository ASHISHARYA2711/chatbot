/* ============================================================
   UIController — DOM Manipulation & Rendering
   
   LAYER 6: DELIVERY LAYER
   Responsibilities:
   - Render messages in UI
   - Handle typing indicator
   - Auto-scroll chat area
   - Parse Markdown to HTML
   - Manage Sidebar state
   - Manage welcome screen visibility
   - Auto-resize textarea input
   ============================================================ */

class UIController {
  constructor() {
    // Cache DOM elements
    this.elements = {
      chatArea:           document.getElementById('chat-area'),
      messagesContainer:  document.getElementById('messages-container'),
      typingIndicator:    document.getElementById('typing-indicator'),
      welcomeScreen:      document.getElementById('welcome-screen'),
      messageInput:       document.getElementById('message-input'),
      sendBtn:            document.getElementById('send-btn'),
      sidebar:            document.getElementById('sidebar'),
      sidebarToggle:      document.getElementById('sidebar-toggle'),
      conversationList:   document.getElementById('conversation-list'),
      newChatBtn:         document.getElementById('new-chat-btn'),
      charCounter:        document.getElementById('char-counter'),
      inputError:         document.getElementById('input-error'),
      fileUpload:         document.getElementById('file-upload'),
      fileIndicator:      document.getElementById('file-indicator'),
      fileName:           document.getElementById('file-name'),
      removeFileBtn:      document.getElementById('remove-file-btn'),
    };

    // Initialize textarea auto-resize
    this._initTextareaResize();

    // Initialize sidebar toggle
    this._initSidebarToggle();
  }

  /* ── Message Rendering ────────────────────────────────── */

  /**
   * Renders a single message to the chat area.
   * @param {Object} message - Message object { id, role, content, timestamp }
   */
  renderMessage(message) {
    const { role, content, timestamp, mode, fileType } = message;

    // Hide welcome screen when first message appears
    this.hideWelcomeScreen();

    // Create message element
    const messageEl = document.createElement('div');
    messageEl.className = `message ${role}-message`;
    messageEl.dataset.messageId = message.id;

    // Avatar
    const avatarEl = document.createElement('div');
    avatarEl.className = 'message-avatar';
    avatarEl.textContent = role === 'user' ? 'U' : 'AI';

    // Body wrapper
    const bodyEl = document.createElement('div');
    bodyEl.className = 'message-body';

    // Content
    const contentEl = document.createElement('div');
    contentEl.className = 'message-content';

    if (role === 'assistant') {
      // Parse markdown for assistant messages
      contentEl.innerHTML = this._parseMarkdown(content);

      // Handle export mode UI
      if (mode === 'export' && fileType) {
        const downloadWrapper = document.createElement('div');
        downloadWrapper.style.marginTop = '15px';
        downloadWrapper.style.paddingTop = '15px';
        downloadWrapper.style.borderTop = '1px solid rgba(255, 255, 255, 0.1)';

        const downloadBtn = document.createElement('button');
        downloadBtn.className = 'download-btn';
        downloadBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align: middle; margin-right: 5px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Download ${fileType.toUpperCase()}`;
        downloadBtn.style.padding = '8px 16px';
        downloadBtn.style.background = '#10a37f';
        downloadBtn.style.color = '#fff';
        downloadBtn.style.border = 'none';
        downloadBtn.style.borderRadius = '6px';
        downloadBtn.style.cursor = 'pointer';
        downloadBtn.style.fontWeight = 'bold';
        downloadBtn.style.fontSize = '14px';
        
        downloadBtn.onclick = async () => {
          try {
            // Provide visual feedback
            const originalText = downloadBtn.innerHTML;
            downloadBtn.innerHTML = '⏳ Generating...';
            downloadBtn.disabled = true;

            const response = await fetch('http://localhost:5000/export', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ content: content, fileType: fileType })
            });

            if (!response.ok) {
              throw new Error('Failed to generate export file.');
            }

            // Get the blob from the response
            const blob = await response.blob();
            const downloadUrl = window.URL.createObjectURL(blob);
            
            // Create a temporary link element to trigger the download
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = downloadUrl;
            
            // Extract filename from Content-Disposition if possible
            let filename = `export_${Date.now()}.${fileType}`;
            const disposition = response.headers.get('Content-Disposition');
            if (disposition && disposition.indexOf('filename=') !== -1) {
              const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
              const matches = filenameRegex.exec(disposition);
              if (matches != null && matches[1]) { 
                filename = matches[1].replace(/['"]/g, '');
              }
            }
            
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            
            // Cleanup
            window.URL.revokeObjectURL(downloadUrl);
            document.body.removeChild(a);

            // Restore button
            downloadBtn.innerHTML = originalText;
            downloadBtn.disabled = false;

          } catch (error) {
            console.error('Export Error:', error);
            alert('Sorry, there was an issue generating your file. Please try again.');
            downloadBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align: middle; margin-right: 5px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Download ${fileType.toUpperCase()}`;
            downloadBtn.disabled = false;
          }
        };

        downloadWrapper.appendChild(downloadBtn);
        contentEl.appendChild(downloadWrapper);
      }
    } else {
      // Plain text for user messages (with basic escaping)
      contentEl.textContent = content;
    }

    // Timestamp
    const timeEl = document.createElement('div');
    timeEl.className = 'message-timestamp';
    timeEl.textContent = this._formatTime(timestamp);

    // Assemble
    bodyEl.appendChild(contentEl);

    bodyEl.appendChild(timeEl);
    messageEl.appendChild(avatarEl);
    messageEl.appendChild(bodyEl);

    // Append to container
    this.elements.messagesContainer.appendChild(messageEl);

    // Bind copy buttons if assistant message has code blocks
    if (role === 'assistant') {
      this._bindCopyButtons(messageEl);
    }

    // Auto-scroll
    this.scrollToBottom();
  }

  /**
   * Renders all messages from a conversation (used when switching conversations).
   * @param {Array} messages - Array of message objects (excluding system)
   */
  renderAllMessages(messages) {
    this.clearMessages();

    if (messages.length === 0) {
      this.showWelcomeScreen();
      return;
    }

    this.hideWelcomeScreen();

    messages.forEach(msg => {
      this.renderMessage(msg);
    });
  }

  /**
   * Clears all messages from the chat area.
   */
  clearMessages() {
    this.elements.messagesContainer.innerHTML = '';
  }

  /* ── Typing Indicator ─────────────────────────────────── */

  /**
   * Shows the typing indicator.
   */
  showTypingIndicator() {
    this.elements.typingIndicator.classList.remove('hidden');
    this.scrollToBottom();
  }

  /**
   * Hides the typing indicator.
   */
  hideTypingIndicator() {
    this.elements.typingIndicator.classList.add('hidden');
  }

  /* ── Welcome Screen ───────────────────────────────────── */

  /**
   * Shows the welcome screen.
   */
  showWelcomeScreen() {
    this.elements.welcomeScreen.classList.remove('hidden');
  }

  /**
   * Hides the welcome screen.
   */
  hideWelcomeScreen() {
    this.elements.welcomeScreen.classList.add('hidden');
  }

  /* ── Scrolling ────────────────────────────────────────── */

  /**
   * Smoothly scrolls the chat area to the bottom.
   */
  scrollToBottom() {
    requestAnimationFrame(() => {
      this.elements.chatArea.scrollTo({
        top: this.elements.chatArea.scrollHeight,
        behavior: 'smooth',
      });
    });
  }

  /* ── Input Management ─────────────────────────────────── */

  /**
   * Returns the current input value and clears the field.
   * @returns {string} Trimmed input value
   */
  getInputValue() {
    const value = this.elements.messageInput.value.trim();
    this.elements.messageInput.value = '';
    this._resetTextareaHeight();
    this._updateSendButton();
    return value;
  }

  /**
   * Sets the input field value (e.g., from suggestion cards).
   * @param {string} text
   */
  setInputValue(text) {
    this.elements.messageInput.value = text;
    this._adjustTextareaHeight();
    this._updateSendButton();
    this.elements.messageInput.focus();
  }

  /**
   * Focuses the input field.
   */
  focusInput() {
    this.elements.messageInput.focus();
  }

  /**
   * Updates the character counter display.
   * @param {number} current - Current character count
   * @param {number} max - Maximum allowed characters
   */
  updateCharCounter(current, max) {
    const counter = this.elements.charCounter;
    if (!counter) return;

    if (current === 0) {
      counter.textContent = '';
      counter.className = 'char-counter';
      return;
    }

    counter.textContent = `${current}/${max}`;
    counter.className = 'char-counter';

    if (current > max) {
      counter.classList.add('over-limit');
    } else if (current > max * 0.85) {
      counter.classList.add('near-limit');
    }
  }

  /**
   * Shows a brief input validation error message.
   * @param {string} message - Error text to display
   */
  showInputError(message) {
    const errorEl = this.elements.inputError;
    if (!errorEl) return;

    errorEl.textContent = message;
    errorEl.classList.add('visible');

    // Auto-hide after 3 seconds
    clearTimeout(this._errorTimeout);
    this._errorTimeout = setTimeout(() => {
      errorEl.classList.remove('visible');
    }, 3000);
  }

  /**
   * Enables or disables the send button based on input content.
   * @private
   */
  _updateSendButton() {
    const hasContent = this.elements.messageInput.value.trim().length > 0;
    const hasFile = !!this.elements.fileUpload.files[0];
    this.elements.sendBtn.disabled = !(hasContent || hasFile);
  }

  /**
   * Sets up the textarea auto-resize behavior.
   * @private
   */
  _initTextareaResize() {
    const textarea = this.elements.messageInput;

    textarea.addEventListener('input', () => {
      this._adjustTextareaHeight();
      this._updateSendButton();
    });
  }

  /**
   * Adjusts textarea height to fit content.
   * @private
   */
  _adjustTextareaHeight() {
    const textarea = this.elements.messageInput;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
  }

  /**
   * Resets textarea to single-line height.
   * @private
   */
  _resetTextareaHeight() {
    this.elements.messageInput.style.height = 'auto';
  }

  /* ── Sidebar ──────────────────────────────────────────── */

  /**
   * Renders the conversation list in the sidebar.
   * @param {Array} conversations - Array of conversation objects
   * @param {string|null} activeId - ID of the currently active conversation
   */
  renderConversationList(conversations, activeId) {
    const list = this.elements.conversationList;
    list.innerHTML = '';

    if (conversations.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'conversation-item';
      empty.style.opacity = '0.5';
      empty.style.cursor = 'default';
      empty.textContent = 'No conversations yet';
      list.appendChild(empty);
      return;
    }

    conversations.forEach(conv => {
      const item = document.createElement('div');
      item.className = `conversation-item${conv.id === activeId ? ' active' : ''}`;
      item.dataset.conversationId = conv.id;

      // Chat icon
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '2');
      icon.setAttribute('stroke-linecap', 'round');
      icon.setAttribute('stroke-linejoin', 'round');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z');
      icon.appendChild(path);

      // Title
      const title = document.createElement('span');
      title.textContent = conv.title;
      title.style.flex = '1';
      title.style.minWidth = '0';
      title.style.overflow = 'hidden';
      title.style.textOverflow = 'ellipsis';
      title.style.whiteSpace = 'nowrap';

      // Delete Button
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'delete-conv-btn';
      deleteBtn.innerHTML = '🗑️';
      deleteBtn.style.background = 'none';
      deleteBtn.style.border = 'none';
      deleteBtn.style.color = '#ff4a4a';
      deleteBtn.style.cursor = 'pointer';
      deleteBtn.style.padding = '0 5px';
      deleteBtn.title = 'Delete Chat';

      item.appendChild(icon);
      item.appendChild(title);
      item.appendChild(deleteBtn);
      list.appendChild(item);
    });
  }

  /**
   * Sets up sidebar toggle for mobile.
   * @private
   */
  _initSidebarToggle() {
    const toggle = this.elements.sidebarToggle;
    const sidebar = this.elements.sidebar;

    // Create overlay element
    this.overlay = document.createElement('div');
    this.overlay.className = 'sidebar-overlay';
    document.body.appendChild(this.overlay);

    toggle.addEventListener('click', () => {
      this._toggleSidebar();
    });

    this.overlay.addEventListener('click', () => {
      this._closeSidebar();
    });
  }

  /**
   * Toggles sidebar visibility on mobile.
   * @private
   */
  _toggleSidebar() {
    const isOpen = this.elements.sidebar.classList.toggle('open');
    if (isOpen) {
      this.overlay.classList.add('active');
    } else {
      this.overlay.classList.remove('active');
    }
  }

  /**
   * Closes the sidebar on mobile.
   * @private
   */
  _closeSidebar() {
    this.elements.sidebar.classList.remove('open');
    this.overlay.classList.remove('active');
  }

  /**
   * Closes sidebar (public method for use after conversation switch on mobile).
   */
  closeSidebar() {
    this._closeSidebar();
  }

  /* ── Markdown Parser ──────────────────────────────────── */

  /**
   * Parses a markdown string into HTML.
   * Supports: headers, bold, italic, inline code, code blocks,
   * ordered/unordered lists, blockquotes, horizontal rules, links.
   *
   * @param {string} text - Markdown text
   * @returns {string} HTML string
   * @private
   */
  _parseMarkdown(text) {
    if (!text) return '';

    let html = text;

    // ── Step 1: Extract code blocks (protect from other parsing) ──
    const codeBlocks = [];
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
      const index = codeBlocks.length;
      const escapedCode = this._escapeHtml(code.trim());
      const language = lang || 'plaintext';
      const header = `<div class="code-block-header"><span>${language}</span><button class="copy-code-btn" data-code="${index}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> Copy</button></div>`;
      codeBlocks.push(code.trim());
      return `%%CODEBLOCK_${index}%%`;
    });

    // ── Step 2: Extract inline code (protect from other parsing) ──
    const inlineCodes = [];
    html = html.replace(/`([^`]+)`/g, (match, code) => {
      const index = inlineCodes.length;
      inlineCodes.push(this._escapeHtml(code));
      return `%%INLINECODE_${index}%%`;
    });

    // ── Step 3: Parse Tables ──
    html = html.replace(/(?:\|.*\|\n)+\|.*\|/g, (match) => {
      const rows = match.trim().split('\n');
      let tableHtml = '<div class="table-container" style="overflow-x:auto; margin: 15px 0;"><table style="width:100%; border-collapse:collapse; text-align:left;">';
      rows.forEach((row, index) => {
        if (row.match(/\|[:\-\s]+\|/)) return; // Skip separator row
        
        // Split by pipe, ignore first and last empty elements caused by leading/trailing pipes
        const cells = row.split('|').filter((_, i, arr) => i > 0 && i < arr.length - 1);
        
        tableHtml += '<tr style="border-bottom: 1px solid rgba(255,255,255,0.1);">';
        cells.forEach(cell => {
          const content = this._parseInline(cell.trim());
          if (index === 0) {
            tableHtml += `<th style="padding: 10px; background: rgba(255,255,255,0.05); font-weight: bold;">${content}</th>`;
          } else {
            tableHtml += `<td style="padding: 10px;">${content}</td>`;
          }
        });
        tableHtml += '</tr>';
      });
      tableHtml += '</table></div>';
      return tableHtml;
    });

    // ── Step 4: Parse block-level elements ──

    // Split into lines for block-level parsing
    const lines = html.split('\n');
    const output = [];
    let inList = false;
    let listType = null; // 'ul' or 'ol'
    let inBlockquote = false;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      // Code block placeholder — pass through
      if (line.trim().startsWith('%%CODEBLOCK_')) {
        if (inList) { output.push(`</${listType}>`); inList = false; }
        if (inBlockquote) { output.push('</blockquote>'); inBlockquote = false; }
        const idx = line.trim().match(/%%CODEBLOCK_(\d+)%%/)[1];
        const code = codeBlocks[idx];
        const escapedCode = this._escapeHtml(code);
        const lang = text.match(new RegExp('```(\\w*)\\n' + this._escapeRegex(code).substring(0, 30)))?.[1] || 'plaintext';
        const header = `<div class="code-block-header"><span>${lang}</span><button class="copy-code-btn" data-code-index="${idx}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> Copy</button></div>`;
        output.push(`<pre>${header}<code>${escapedCode}</code></pre>`);
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(line.trim())) {
        if (inList) { output.push(`</${listType}>`); inList = false; }
        if (inBlockquote) { output.push('</blockquote>'); inBlockquote = false; }
        output.push('<hr>');
        continue;
      }

      // Headers
      const headerMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (headerMatch) {
        if (inList) { output.push(`</${listType}>`); inList = false; }
        if (inBlockquote) { output.push('</blockquote>'); inBlockquote = false; }
        const level = headerMatch[1].length;
        const text = this._parseInline(headerMatch[2]);
        output.push(`<h${level + 1}>${text}</h${level + 1}>`);
        continue;
      }

      // Blockquote
      if (line.trim().startsWith('> ')) {
        if (inList) { output.push(`</${listType}>`); inList = false; }
        if (!inBlockquote) {
          output.push('<blockquote>');
          inBlockquote = true;
        }
        const quoteContent = this._parseInline(line.trim().slice(2));
        output.push(`<p>${quoteContent}</p>`);
        continue;
      } else if (inBlockquote) {
        output.push('</blockquote>');
        inBlockquote = false;
      }

      // Unordered list
      if (/^\s*[-*]\s+/.test(line)) {
        if (!inList || listType !== 'ul') {
          if (inList) output.push(`</${listType}>`);
          output.push('<ul>');
          inList = true;
          listType = 'ul';
        }
        const content = this._parseInline(line.replace(/^\s*[-*]\s+/, ''));
        output.push(`<li>${content}</li>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+[.)]\s+/.test(line)) {
        if (!inList || listType !== 'ol') {
          if (inList) output.push(`</${listType}>`);
          output.push('<ol>');
          inList = true;
          listType = 'ol';
        }
        const content = this._parseInline(line.replace(/^\s*\d+[.)]\s+/, ''));
        output.push(`<li>${content}</li>`);
        continue;
      }

      // Close list if no longer in list items
      if (inList) {
        output.push(`</${listType}>`);
        inList = false;
      }

      // Empty line
      if (line.trim() === '') {
        continue;
      }

      // Regular paragraph
      const inlineContent = this._parseInline(line);
      output.push(`<p>${inlineContent}</p>`);
    }

    // Close any remaining open tags
    if (inList) output.push(`</${listType}>`);
    if (inBlockquote) output.push('</blockquote>');

    html = output.join('\n');

    // ── Step 5: Restore inline code ──
    inlineCodes.forEach((code, i) => {
      html = html.replace(`%%INLINECODE_${i}%%`, `<code>${code}</code>`);
    });

    return html;
  }

  /**
   * Parses inline markdown elements (bold, italic, links, inline code placeholders).
   * @param {string} text
   * @returns {string}
   * @private
   */
  _parseInline(text) {
    let result = text;

    // Bold: **text**
    result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Italic: *text*
    result = result.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');

    // Links: [text](url)
    result = result.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    return result;
  }

  /**
   * Escapes HTML special characters.
   * @param {string} text
   * @returns {string}
   * @private
   */
  _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Escapes special regex characters in a string.
   * @param {string} str
   * @returns {string}
   * @private
   */
  _escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Binds click handlers to "Copy" buttons in code blocks.
   * @param {HTMLElement} messageEl - The message element containing code blocks
   * @private
   */
  _bindCopyButtons(messageEl) {
    const buttons = messageEl.querySelectorAll('.copy-code-btn');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        // Get the code content from the adjacent <code> element
        const pre = btn.closest('pre');
        const codeEl = pre?.querySelector('code');
        if (!codeEl) return;

        const codeText = codeEl.textContent;

        navigator.clipboard.writeText(codeText).then(() => {
          const originalHTML = btn.innerHTML;
          btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg> Copied!`;
          btn.style.color = '#10a37f';

          setTimeout(() => {
            btn.innerHTML = originalHTML;
            btn.style.color = '';
          }, 2000);
        }).catch(() => {
          // Fallback: select text
          const range = document.createRange();
          range.selectNode(codeEl);
          window.getSelection().removeAllRanges();
          window.getSelection().addRange(range);
        });
      });
    });
  }

  /* ── Utilities ────────────────────────────────────────── */

  /**
   * Formats a Unix timestamp into a readable time string.
   * @param {number} timestamp - Unix timestamp in ms
   * @returns {string} Formatted time (e.g., "2:30 PM")
   * @private
   */
  _formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }


  /* ── File Attachment Handling ───────────────────────────── */

  /**
   * Shows the file indicator pill.
   * @param {string} filename 
   */
  showFileIndicator(filename) {
    this.elements.fileName.textContent = filename;
    this.elements.fileIndicator.classList.remove('hidden');
    this._updateSendButton();
  }

  /**
   * Hides the file indicator and clears the file input.
   */
  hideFileIndicator() {
    this.elements.fileIndicator.classList.add('hidden');
    this.elements.fileUpload.value = '';
    this.elements.fileName.textContent = '';
    this._updateSendButton();
  }

  /**
   * Returns the currently selected file.
   * @returns {File|null}
   */
  getFile() {
    return this.elements.fileUpload.files[0] || null;
  }
}

export { UIController };
