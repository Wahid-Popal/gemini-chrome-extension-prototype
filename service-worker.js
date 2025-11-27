import { GEMINI_CONFIG } from './config.js';

// Store conversation history per browser tab
const conversationHistory = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "sendToGemini",
    title: "Ask Gemini about '%s'", 
    contexts: ["selection"] 
  });
});

// Listener for context menu selection
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "sendToGemini") {
    const selectedText = info.selectionText;
    sendToGemini(selectedText, tab.id, selectedText); 
  }
});

// Listener for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "callGeminiFromButton" && sender.tab) {
        const articleContent = request.articleContent;
        conversationHistory.delete(sender.tab.id);
        sendToGemini(request.text, sender.tab.id, request.text, articleContent, false);
    }
    else if (request.action === "sendFollowUpQuestion" && sender.tab) {
        sendToGemini(request.text, sender.tab.id, request.selectedText, null, true);
    }
});
// ... (start of sendToGemini function)

async function sendToGemini(text, tabId, selectedTextForDisplay, articleContent, isFollowUp = false) {
  const API_KEY = GEMINI_CONFIG.API_KEY;
  
  // loading state – no verdict yet
  displayResponse("Analyzing selection...", tabId, selectedTextForDisplay, true);

  try {
    // Initialize conversation history for this tab if needed
    if (!conversationHistory.has(tabId)) {
      conversationHistory.set(tabId, []);
    }

    const history = conversationHistory.get(tabId);

    // Build the prompt: include document context for first message only
    let prompt = text;
    if (!isFollowUp && articleContent) {
      prompt = `Here is the document to analyze:\n\n${articleContent}\n\nAnalyze the following text and provide a concise summary or verdict: "${text}"`;
    } else {
      prompt = text;
    }

    // Add user message to conversation history
    history.push({
      role: "user",
      parts: [{ text: prompt }]
    });

    // Build API request with full conversation history (for multi-turn support)
    const requestBody = {
      systemInstruction: {
        parts: [
          { text: "You are a fact checker web extension. Users will send you selected text for you to check or explain. Use other sources to corroborate your conclusions. If the user selects something seemingly non-sensical, respond with a message to suggest the user to select something else." }
        ]
      },
      tools: [{ googleSearch: {} }],
      contents: history
    };

    // Send request to Google Gemini API with conversation history
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${API_KEY}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });
    
    // Handle HTTP errors from API
    if (!response.ok) {
        const errorText = await response.text();
        displayResponse(`API Request Failed with status ${response.status}: ${errorText}`, tabId, selectedTextForDisplay);
        history.pop();
        return;
    }

    // Parse JSON response from API
    const data = await response.json();
    
    // Check if API returned any candidates (responses)
    if (data.candidates && data.candidates.length === 0) {
        let safetyReason = `Blocked by API: ${data.promptFeedback?.blockReason || "Unknown reason."}`;
        displayResponse(safetyReason, tabId, selectedTextForDisplay);
        history.pop();
        return;
    }
    
    // Extract the text response from API
    let llmResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!llmResponse) {
        console.error("Unexpected API JSON structure:", data);
        displayResponse("Error generating response. Check service worker console for API JSON details.", tabId, selectedTextForDisplay);
        history.pop();
        return;
    }

    // Store model response in conversation history for multi-turn support
    history.push({
      role: "model",
      parts: [{ text: llmResponse }]
    });

    // Extract web sources and citations from grounding metadata
    const groundingMetadata = data.candidates?.[0]?.groundingMetadata;

    let sources = [];
    if (groundingMetadata && groundingMetadata.groundingChunks) {
        sources = groundingMetadata.groundingChunks.map(chunk => ({
            url: chunk.web.uri,
            title: chunk.web.title || "No Title Available" 
        }));
    }

    // Format sources as markdown links and append to response
    let sourcesText = '';
    if (sources.length > 0) {
        sourcesText += '\n\n**Sources:**\n';
        sources.forEach((source, index) => {
            sourcesText += `${index + 1}. [${source.title}](${source.url})\n`;
        });
    }

    llmResponse = llmResponse + sourcesText;

    // 🔹 NEW: infer a simple verdict from the response text
    const verdict = inferVerdictFromResponse(llmResponse);

    // Send formatted response with sources and verdict back to content script
    displayResponse(llmResponse, tabId, selectedTextForDisplay, false, verdict); 
    
  } catch (error) {
    console.error("Gemini API call failed:", error.message || error);
    displayResponse(`API Error: ${error.message || 'Check service worker console for details.'}`, tabId, selectedTextForDisplay);
    // Remove user message from history if API call fails to maintain consistency
    if (conversationHistory.has(tabId)) {
      conversationHistory.get(tabId).pop();
    }
  }
}

// 🔹 NEW: simple heuristic to guess a verdict from the LLM text
function inferVerdictFromResponse(text) {
  if (!text) return "Needs review";

  const lower = text.toLowerCase();

  if (
    lower.includes("not supported") ||
    lower.includes("false") ||
    lower.includes("no strong evidence") ||
    lower.includes("inaccurate")
  ) {
    return "Likely false";
  }

  if (
    lower.includes("supported by") ||
    lower.includes("strong evidence") ||
    lower.includes("is true") ||
    lower.includes("well-established") ||
    lower.includes("accurate")
  ) {
    return "Likely true";
  }

  if (
    lower.includes("partially true") ||
    lower.includes("mixed") ||
    lower.includes("uncertain") ||
    lower.includes("some evidence")
  ) {
    return "Mixed / unclear";
  }

  return "Needs review";
}

// Send response back to content script for display in UI
// 🔹 UPDATED: optional verdict parameter
function displayResponse(llmResponse, tabId, selectedText, isLoading = false, verdict = null) {
  chrome.tabs.sendMessage(tabId, {
    action: "displayLLMResponse",
    response: llmResponse,
    selectedText: selectedText,
    isLoading: isLoading,
    verdict: verdict
  }).catch(error => {
    console.warn("Could not send message to tab (content script not ready or tab closed):", error); 
  });
}
