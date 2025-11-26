
(function () {
  // Prevent multiple instances of the extension UI from being injected
  if (document.getElementById("gemini-extension-root")) return;

  // Create root element for extension UI
  const root = document.createElement("div");
  root.id = "gemini-extension-root";

  root.innerHTML = `
  
    <div id="gemini-trigger-btn">
      <div class="gemini-sparkle"></div>
      <span>Ask Gemini</span>
    </div>

    <button id="gemini-debug-btn">Debug UI</button>

    <div id="gemini-chat-window">
      <div class="gemini-header">
        <div class="gemini-header-title">Gemini Assistant</div>
        <button class="gemini-close-btn">&times;</button>
      </div>
      
      <div class="gemini-body" id="gemini-body-content">
      </div>

      <label class="gemini-ask-question-label" for="question">Follow-up Question</label>
      
      <div class="gemini-ask-question">
        <input type="text" id="question" name="question" placeholder="Ask a follow-up question...">
        <button id="question-send-btn">Send</button>
      </div>
    </div>
  `;

  document.body.appendChild(root);

  const triggerBtn = root.querySelector("#gemini-trigger-btn");
  const debugBtn = root.querySelector("#gemini-debug-btn");
  const chatWindow = root.querySelector("#gemini-chat-window");
  const chatBody = root.querySelector("#gemini-body-content");
  const closeBtn = root.querySelector(".gemini-close-btn");
  const questionInput = root.querySelector("#question");
  const sendBtn = root.querySelector("#question-send-btn");

  let currentSelection = "";
  let isChatOpen = false;

  // Display loading animation while API processes request
  const getLoadingHTML = () => `
    <div class="gemini-loader-container">
      <div class="gemini-spinner"></div>
      <div>Thinking...</div>
    </div>
  `;

  // Format API response as HTML with markdown conversion and context display
  const getResultHTML = (text, context) => {
    const converter = new showdown.Converter();
    const htmlText = converter.makeHtml(text);
    
    return `
      <div class="gemini-response-text">${htmlText}</div>
      <div class="gemini-context-label">Analyzed Text:</div>
      <div class="gemini-context-text">"${context}"</div>
    `;
  }
    
  function showButton(rect) {
    // Don't show button if chat window is already open
    if (isChatOpen) return;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    triggerBtn.style.display = "flex";
    triggerBtn.style.top = `${rect.top + scrollY - 40}px`;
    triggerBtn.style.left = `${rect.left + scrollX}px`;
  }

  function hideButton() {
    triggerBtn.style.display = "none";
  }

  function openChat(htmlContent) {
    isChatOpen = true;
    hideButton();
    chatBody.innerHTML = htmlContent;
    chatWindow.style.display = "flex";
  }

  function closeChat() {
    isChatOpen = false;
    chatWindow.style.display = "none";
  }

  // Event Listeners
  // Detect text selection and show trigger button

  document.addEventListener("mouseup", () => {
    setTimeout(() => {
      const selection = window.getSelection();
      const text = selection.toString().trim();
      if (text.length > 0) {
        currentSelection = text;
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        showButton(rect);
      } else {
        hideButton();
      }
    }, 10);
  });

  document.addEventListener("scroll", hideButton);

  // Handle text selection trigger button click
  triggerBtn.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    openChat(getLoadingHTML());
    const articleContent = document.body.innerText;

    chrome.runtime.sendMessage({
      action: "callGeminiFromButton",
      text: currentSelection,
      articleContent: articleContent
    });
  });

  // Debug button: test UI with placeholder text
  debugBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    console.log("Debug button clicked");
    
    openChat(getResultHTML(
        "This is a placeholder response. If you see this, the UI is working!", 
        "Debug Button Clicked"
    ));
  });

  // Close button listener
  closeBtn.addEventListener("click", closeChat);

  // Handle follow-up question submission via send button
  sendBtn.addEventListener("click", () => {
    const question = questionInput.value.trim();
    if (question.length === 0) return;

    const userMessage = `<div class="gemini-user-message"><strong>You:</strong> ${question}</div>`;
    chatBody.innerHTML += userMessage;
    
    questionInput.value = "";
    
    chatBody.innerHTML += getLoadingHTML();
    chatBody.scrollTop = chatBody.scrollHeight;

    chrome.runtime.sendMessage({
      action: "sendFollowUpQuestion",
      text: question,
      selectedText: currentSelection
    });
  });

  // Support Enter key for sending follow-up questions
  questionInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") {
      sendBtn.click();
    }
  });

  // Listen for responses from service worker and display in chat window
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "displayLLMResponse") {
      const { response, selectedText, isLoading } = request; 
      
      if (isLoading) {
        openChat(getLoadingHTML());
        return;
      }
      
      if (chatWindow.style.display === "flex") {
        // Append follow-up response to existing conversation
        const assistantMessage = `<div class="gemini-assistant-message"><strong>Gemini:</strong> ${getResultHTMLContent(response)}</div>`;
        chatBody.innerHTML += assistantMessage;
        chatBody.scrollTop = chatBody.scrollHeight;
      } else {
        // First response: show with context
        openChat(getResultHTML(response, selectedText));
      }
    }
  });

  // Extract and convert markdown response to HTML for display
  const getResultHTMLContent = (text) => {
    const converter = new showdown.Converter();
    const htmlText = converter.makeHtml(text);
    return htmlText;
  };

})();