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
        <!-- 🔹 NEW: Quick verdict badge -->
        <span id="gemini-verdict-badge" class="gemini-verdict-badge"></span>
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
  const verdictBadge = root.querySelector("#gemini-verdict-badge"); // 🔹 NEW

  let currentSelection = "";
  let isChatOpen = false;

  // 🔹 NEW: basic styling + default state for verdict badge
  if (verdictBadge) {
    verdictBadge.style.display = "none";
    verdictBadge.style.marginLeft = "8px";
    verdictBadge.style.padding = "2px 8px";
    verdictBadge.style.borderRadius = "999px";
    verdictBadge.style.fontSize = "12px";
    verdictBadge.style.fontWeight = "500";
  }

  // 🔹 NEW: helper to update verdict badge text/colour
  function updateVerdictBadge(verdict, isLoading) {
    if (!verdictBadge) return;

    if (isLoading) {
      verdictBadge.style.display = "inline-block";
      verdictBadge.textContent = "Checking...";
      verdictBadge.style.backgroundColor = "#e5e7eb"; // grey
      verdictBadge.style.color = "#374151";
      verdictBadge.title = "Analyzing the selected text...";
      return;
    }

    if (!verdict) {
      verdictBadge.style.display = "none";
      verdictBadge.title = "";
      return;
    }

    verdictBadge.style.display = "inline-block";
    verdictBadge.textContent = verdict;

    const v = verdict.toLowerCase();

    if (v.includes("likely true")) {
      verdictBadge.style.backgroundColor = "#dcfce7"; // light green
      verdictBadge.style.color = "#166534";           // dark green
    } else if (v.includes("likely false")) {
      verdictBadge.style.backgroundColor = "#fee2e2"; // light red
      verdictBadge.style.color = "#991b1b";           // dark red
    } else if (v.includes("mixed")) {
      verdictBadge.style.backgroundColor = "#fef3c7"; // light yellow
      verdictBadge.style.color = "#92400e";           // dark amber
    } else {
      verdictBadge.style.backgroundColor = "#e5e7eb"; // grey
      verdictBadge.style.color = "#374151";
    }

    // 🔹 NEW: tooltip explanation for transparency
    let tooltip = "";
    if (v.includes("likely true")) {
      tooltip = "Evidence-supported language detected in Gemini's response.";
    } else if (v.includes("likely false")) {
      tooltip = "Response indicates contradictions or lack of supporting evidence.";
    } else if (v.includes("mixed")) {
      tooltip = "Gemini shows mixed or uncertain signals about this claim.";
    } else {
      tooltip = "Insufficient certainty — further manual verification is recommended.";
    }
    verdictBadge.title = tooltip;
  }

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
    updateVerdictBadge(null, false); // 🔹 hide verdict when closing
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
    updateVerdictBadge(null, true); // 🔹 show "Checking..." while waiting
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
    updateVerdictBadge("Needs review", false); // 🔹 simple state for debug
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

    updateVerdictBadge(null, true); // 🔹 loading for follow-up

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
      const { response, selectedText, isLoading, verdict } = request; 
      
      if (isLoading) {
        openChat(getLoadingHTML());
        updateVerdictBadge(null, true);
        return;
      }
      
      // not loading anymore – update verdict badge based on message
      updateVerdictBadge(verdict, false);

      if (chatWindow.style.display === "flex") {
        // 🔹 Remove the most recent loader before appending the answer
        const loaders = chatBody.querySelectorAll(".gemini-loader-container");
        if (loaders.length > 0) {
          loaders[loaders.length - 1].remove();
        }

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
