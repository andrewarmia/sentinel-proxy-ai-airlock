import { useState, useRef, useEffect, useCallback } from 'react'
import { Send, Shield, Loader2, X, Eye, User, Settings, Copy, Check } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism'
import axios from 'axios'

// Custom hook for typewriter effect
function useTypewriter(text: string, speed: number = 8, shouldAnimate: boolean = true) {
  const [displayedText, setDisplayedText] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const prevTextRef = useRef('')
  const animationRef = useRef<number | null>(null)

  useEffect(() => {
    // If text changed and we should animate, start typewriter
    if (text && shouldAnimate && text !== prevTextRef.current) {
      prevTextRef.current = text
      setIsTyping(true)
      setDisplayedText('')
      let currentIndex = 0

      // Clear any existing animation
      if (animationRef.current) {
        clearInterval(animationRef.current)
      }

      animationRef.current = setInterval(() => {
        if (currentIndex < text.length) {
          setDisplayedText(text.slice(0, currentIndex + 1))
          currentIndex++
        } else {
          setIsTyping(false)
          setDisplayedText(text)
          if (animationRef.current) {
            clearInterval(animationRef.current)
            animationRef.current = null
          }
        }
      }, speed)

      return () => {
        if (animationRef.current) {
          clearInterval(animationRef.current)
          animationRef.current = null
        }
      }
    } else if (!shouldAnimate) {
      // If not animating, show full text immediately
      setDisplayedText(text)
      setIsTyping(false)
      prevTextRef.current = text
    }
  }, [text, speed, shouldAnimate])

  return { displayedText: displayedText || text, isTyping }
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  originalPrompt?: string
  redactedItems?: Array<{ type: string; value: string }>
  threatsPrevented?: number
  sanitizedPrompt?: string
  timestamp: Date
  isScanning?: boolean
  isStreaming?: boolean
  displayedContent?: string
}

interface ChatInterfaceProps {
  paranoiaLevel: 'low' | 'medium' | 'high'
  onStatsUpdate: () => void
  sessionId: string | null
  onSessionIdChange: (id: string | null) => void
  stats: {
    requests_processed: number
    threats_prevented: number
    threats_prevented_today?: number
    recent_redactions: any[]
  }
  setParanoiaLevel: (level: 'low' | 'medium' | 'high') => void
}

export default function ChatInterface({ paranoiaLevel, onStatsUpdate, sessionId, onSessionIdChange, stats, setParanoiaLevel }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [openSecurityPanel, setOpenSecurityPanel] = useState<string | null>(null)
  const [showParanoiaMenu, setShowParanoiaMenu] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const loadSessionMessages = useCallback(async (sessionId: string) => {
    try {
      const response = await axios.get(`http://localhost:8000/sessions/${sessionId}/messages`)
      
      // Build messages array and track the last user message for assistant messages
      let lastUserPrompt: string | undefined = undefined
      let lastSanitizedPrompt: string | undefined = undefined
      const loadedMessages: Message[] = response.data.map((msg: any) => {
        if (msg.role === 'user') {
          // Store the original and sanitized prompts for the next assistant message
          lastUserPrompt = msg.content
          lastSanitizedPrompt = msg.content_sanitized
          return {
            id: msg.id,
            role: msg.role,
            content: msg.content,
            originalPrompt: msg.content,
            sanitizedPrompt: msg.content_sanitized,
            redactedItems: msg.redacted_items || [],
            threatsPrevented: 0,
            timestamp: new Date(msg.created_at),
            displayedContent: msg.content,
          }
        } else {
          // For assistant messages, use the last user prompt and sanitized prompt
          const assistantMsg: Message = {
            id: msg.id,
            role: msg.role,
            content: msg.content,
            originalPrompt: lastUserPrompt,
            sanitizedPrompt: lastSanitizedPrompt, // Use the sanitized USER prompt, not the AI response
            redactedItems: msg.redacted_items || [],
            threatsPrevented: Array.isArray(msg.redacted_items) ? msg.redacted_items.length : 0,
            timestamp: new Date(msg.created_at),
            displayedContent: msg.content,
          }
          // Clear after using
          lastUserPrompt = undefined
          lastSanitizedPrompt = undefined
          return assistantMsg
        }
      })
      setMessages(loadedMessages)
    } catch (error) {
      console.error('Failed to load session messages:', error)
    }
  }, [])

  // Load messages when session changes
  const prevSessionIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (sessionId) {
      // Only reload if sessionId actually changed (not just updated)
      if (prevSessionIdRef.current !== sessionId) {
        loadSessionMessages(sessionId)
        prevSessionIdRef.current = sessionId
      }
    } else {
      setMessages([])
      prevSessionIdRef.current = null
    }
  }, [sessionId, loadSessionMessages])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  // Auto-scroll when messages change or during typing
  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  // Auto-scroll during typewriter effect (more frequent)
  useEffect(() => {
    const streamingMessage = messages.find(m => m.isStreaming && m.role === 'assistant')
    if (streamingMessage) {
      const scrollInterval = setInterval(() => {
        scrollToBottom()
      }, 50) // Scroll every 50ms during typing
      return () => clearInterval(scrollInterval)
    }
  }, [messages, scrollToBottom])

  const handleSend = async () => {
    if (!input.trim() || isLoading || isScanning) return

    const promptText = input.trim()
    const userMessageId = Date.now().toString()
    const userMessage: Message = {
      id: userMessageId,
      role: 'user',
      content: promptText,
      timestamp: new Date(),
      isScanning: true,
      displayedContent: promptText,
    }

    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setIsScanning(true)
    setIsLoading(true)

    try {
      await new Promise(resolve => setTimeout(resolve, 2000))

      const response = await axios.post('http://localhost:8000/chat', {
        prompt: promptText,
        sensitivity_level: paranoiaLevel,
        session_id: sessionId,
      }, {
        timeout: 30000
      })

      if (response.data.session_id && response.data.session_id !== sessionId) {
        // Update session ID but prevent reloading messages (they're already in state)
        // Update the ref to prevent useEffect from triggering a reload
        prevSessionIdRef.current = response.data.session_id
        onSessionIdChange(response.data.session_id)
        // Don't call loadSessionMessages here - messages are already in state
      }

      setMessages((prev) => prev.map(msg => 
        msg.id === userMessageId 
          ? { ...msg, isScanning: false }
          : msg
      ))

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: response.data.response,
        originalPrompt: promptText,
        redactedItems: response.data.redacted_items,
        threatsPrevented: response.data.threats_prevented,
        sanitizedPrompt: response.data.sanitized_prompt || '',
        timestamp: new Date(),
        isStreaming: true,
        displayedContent: '',
      }
      
      // Debug: Log the sanitized prompt to verify it's being received
      console.log('Sanitized prompt received:', response.data.sanitized_prompt)

      setMessages((prev) => [...prev, assistantMessage])
      onStatsUpdate()
      
      // Refresh sessions to update chat title
      // Small delay to allow backend to update title
      setTimeout(() => {
        // Trigger a session refresh in the parent component
        if (window.dispatchEvent) {
          window.dispatchEvent(new CustomEvent('refreshSessions'))
        }
      }, 500)
    } catch (error: any) {
      console.error('Error sending message:', error)
      
      setMessages((prev) => prev.map(msg => 
        msg.id === userMessageId 
          ? { ...msg, isScanning: false }
          : msg
      ))

      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: error?.response?.data?.detail || error?.message || 'Error: Failed to process your request. Please check your backend server and try again.',
        timestamp: new Date(),
        displayedContent: error?.response?.data?.detail || error?.message || 'Error: Failed to process your request. Please check your backend server and try again.',
      }
      setMessages((prev) => [...prev, errorMessage])
    } finally {
      setIsLoading(false)
      setIsScanning(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }


  // Code block copy functionality
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null)
  const copyToClipboard = (text: string, codeId: string) => {
    navigator.clipboard.writeText(text)
    setCopiedCodeId(codeId)
    setTimeout(() => setCopiedCodeId(null), 2000)
  }

  return (
    <div className="flex flex-col h-full bg-gray-950 relative overflow-hidden">
      {/* Messages Area - Scrollable */}
      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-4xl mx-auto px-4 py-12">
          {messages.length === 0 && (
            <div className="flex items-center justify-center h-full min-h-[60vh]">
              <div className="text-center">
                <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Shield className="w-8 h-8 text-emerald-500" />
                </div>
                <h2 className="text-3xl font-semibold text-white mb-3">Welcome to SentinelProxy</h2>
                <p className="text-gray-400 max-w-md text-lg leading-relaxed">
                  Your AI interactions are protected. Sensitive data is automatically redacted before
                  being sent to AI models, then seamlessly restored in responses.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-8">
            <AnimatePresence mode="popLayout">
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ 
                    duration: 0.3,
                    ease: [0.4, 0, 0.2, 1]
                  }}
                  layout
                  className={`flex gap-4 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {message.role === 'user' ? (
                    // User Message - Right Aligned, Minimal
                    <div className="flex gap-3 max-w-[80%] flex-row-reverse">
                      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-800 flex items-center justify-center border border-gray-700">
                        <User className="w-4 h-4 text-gray-400" />
                      </div>
                      <div className="flex-1">
                        <div className="text-gray-100 text-[15px] leading-7 whitespace-pre-wrap px-4 py-3 rounded-lg border border-gray-800 bg-gray-900/50">
                          {message.content}
                        </div>
                      </div>
                    </div>
                  ) : (
                    // AI Message - Left Aligned, Clean
                    <div className="flex gap-3 max-w-[80%] flex-row">
                      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                        <Shield className="w-4 h-4 text-emerald-500" />
                      </div>
                      <div className="flex-1">
                        <div className="text-gray-100 text-[15px] leading-7 px-4 py-3 rounded-lg border border-gray-800 bg-gray-900/50">
                          {message.role === 'assistant' ? (
                            <TypewriterMessage 
                              message={message} 
                              copyToClipboard={copyToClipboard}
                              copiedCodeId={copiedCodeId}
                            />
                          ) : (
                            <div className="whitespace-pre-wrap">{message.content}</div>
                          )}
                        </div>

                        {/* Security Panel Toggle for Assistant Messages */}
                        {message.role === 'assistant' && message.threatsPrevented !== undefined && message.threatsPrevented > 0 && (
                          <button
                            onClick={() => setOpenSecurityPanel(openSecurityPanel === message.id ? null : message.id)}
                            className="mt-3 text-xs text-emerald-500 hover:text-emerald-400 flex items-center gap-1.5 transition-colors"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>{message.threatsPrevented} threat{message.threatsPrevented !== 1 ? 's' : ''} prevented</span>
                          </button>
                        )}

                        {/* Security X-Ray Panel */}
                        <AnimatePresence>
                          {openSecurityPanel === message.id && message.role === 'assistant' && (
                            <motion.div
                              key={`security-panel-${message.id}`}
                              initial={{ opacity: 0, y: -8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.2, ease: 'easeOut' }}
                              style={{ transformOrigin: 'top' }}
                            >
                              <SecurityXRayPanel
                                message={message}
                                onClose={() => setOpenSecurityPanel(null)}
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* Typing Indicator - After messages */}
          {isLoading && (
            <div className="flex gap-3 justify-start">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                <Shield className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="px-4 py-3 rounded-lg border border-gray-800 bg-gray-900/50">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-typing-dot-1"></div>
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-typing-dot-2"></div>
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-typing-dot-3"></div>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Input Area */}
      <div className="flex-shrink-0 pb-6 pt-4">
        <div className="max-w-3xl mx-auto px-4">
          {/* Security Stats (Subtle Indicator) */}
          <div className="flex items-center justify-center mb-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <Shield className="w-3 h-3" />
              <span>{(stats.threats_prevented_today ?? stats.threats_prevented ?? 0)} threats prevented today</span>
            </div>
          </div>

          {/* Floating Input Card */}
          <div className="relative">
            <div className="flex items-center gap-2 bg-gray-900 border border-gray-800 rounded-2xl shadow-xl hover:shadow-2xl transition-all focus-within:border-gray-700 focus-within:shadow-2xl min-h-[56px] backdrop-blur-sm">
              {/* Paranoia Menu Button */}
              <button
                onClick={() => setShowParanoiaMenu(!showParanoiaMenu)}
                className="p-2.5 text-gray-400 hover:text-gray-300 transition-colors flex-shrink-0 self-center"
                title="Security Level"
              >
                <Settings className="w-5 h-5" />
              </button>

              {/* Paranoia Menu Dropdown */}
              {showParanoiaMenu && (
                <div className="absolute bottom-full left-0 mb-2 bg-gray-900 border border-gray-800 rounded-lg shadow-xl p-2 z-10 min-w-[120px]">
                  <div className="text-xs font-medium text-gray-300 mb-2 px-2">Security Level</div>
                  {(['low', 'medium', 'high'] as const).map((level) => (
                    <button
                      key={level}
                      onClick={() => {
                        setShowParanoiaMenu(false)
                        setParanoiaLevel(level)
                      }}
                      className={`w-full text-left px-3 py-2 rounded text-sm transition-colors ${
                        paranoiaLevel === level
                          ? 'bg-emerald-600 text-white font-medium'
                          : 'text-gray-300 hover:bg-gray-800'
                      }`}
                    >
                      {level.charAt(0).toUpperCase() + level.slice(1)}
                    </button>
                  ))}
                </div>
              )}

              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Message SentinelProxy..."
                className="flex-1 resize-none border-0 focus:outline-none px-4 py-4 text-gray-100 placeholder-gray-500 bg-transparent text-[15px] leading-6"
                rows={1}
                disabled={isLoading}
                style={{ minHeight: '24px', maxHeight: '200px' }}
              />

              <button
                onClick={handleSend}
                disabled={isLoading || isScanning || !input.trim()}
                className="p-2.5 m-2 rounded-xl bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:scale-105 active:scale-95"
              >
                {isScanning ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Typewriter Message Component
interface TypewriterMessageProps {
  message: Message
  copyToClipboard: (text: string, codeId: string) => void
  copiedCodeId: string | null
}

function TypewriterMessage({ message, copyToClipboard, copiedCodeId }: TypewriterMessageProps) {
  const fullContent = message.displayedContent || message.content
  const { displayedText, isTyping } = useTypewriter(
    fullContent,
    8, // 8ms per character
    message.isStreaming === true // Only animate if explicitly streaming
  )

  // Append cursor character to content if typing
  const contentToRender = isTyping ? displayedText + '|' : fullContent

  return (
    <div className="prose prose-invert max-w-none prose-pre:bg-gray-900 prose-pre:border prose-pre:border-gray-800">
      <ReactMarkdown
        components={{
          code({ node, inline, className, children, ...props }: any) {
            const match = /language-(\w+)/.exec(className || '')
            const codeString = String(children).replace(/\n$/, '')
            const codeId = `code-${message.id}-${Date.now()}-${Math.random()}`
            
            if (!inline && match) {
              return (
                <div className="relative group my-4">
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
                    <button
                      onClick={() => copyToClipboard(codeString, codeId)}
                      className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded border border-gray-700 text-gray-300 hover:text-white transition-colors"
                      title="Copy code"
                    >
                      {copiedCodeId === codeId ? (
                        <Check className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <SyntaxHighlighter
                    style={vscDarkPlus}
                    language={match[1]}
                    PreTag="div"
                    customStyle={{
                      margin: 0,
                      borderRadius: '8px',
                      padding: '16px',
                      fontSize: '14px',
                    }}
                    {...props}
                  >
                    {codeString}
                  </SyntaxHighlighter>
                </div>
              )
            }
            return (
              <code className="bg-gray-800 text-emerald-400 px-1.5 py-0.5 rounded text-sm font-mono" {...props}>
                {children}
              </code>
            )
          },
          p: ({ children, ...props }: any) => {
            // Style the cursor character if it's the last character
            if (isTyping && typeof children === 'string' && children.endsWith('|')) {
              const textWithoutCursor = children.slice(0, -1)
              return (
                <p {...props}>
                  {textWithoutCursor}
                  <span className="typewriter-cursor">|</span>
                </p>
              )
            }
            return <p {...props}>{children}</p>
          }
        }}
      >
        {contentToRender}
      </ReactMarkdown>
    </div>
  )
}

// Security X-Ray Panel Component
interface SecurityXRayPanelProps {
  message: Message
  onClose: () => void
}

function SecurityXRayPanel({ message, onClose }: SecurityXRayPanelProps) {
  const getThreatReport = () => {
    if (!message.redactedItems || message.redactedItems.length === 0) {
      return []
    }
    
    const threatCounts: Record<string, number> = {}
    message.redactedItems.forEach((item) => {
      const type = item.type.replace(/_/g, ' ').toLowerCase()
      threatCounts[type] = (threatCounts[type] || 0) + 1
    })
    
    return Object.entries(threatCounts).map(([type, count]) => ({
      type: type.charAt(0).toUpperCase() + type.slice(1),
      count
    }))
  }
  
  const threatReport = getThreatReport()
  
  return (
    <div className="mt-3 bg-gray-800 border border-gray-700 rounded-lg overflow-hidden">
      <div className="bg-gray-800 border-b border-gray-700 px-4 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-green-500" />
          <h3 className="text-green-500 font-semibold text-sm">Security Audit Log</h3>
        </div>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-300 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      
      <div className="p-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-300 uppercase tracking-wider">
            <Eye className="w-4 h-4" />
            <span>What You Typed</span>
          </div>
          <div className="bg-gray-900 border border-gray-700 rounded p-3 font-mono text-sm">
            <SensitiveTextHighlighter 
              text={message.originalPrompt || ''} 
              redactedItems={message.redactedItems || []}
            />
          </div>
        </div>
        
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-green-500 uppercase tracking-wider">
            <Shield className="w-4 h-4" />
            <span>What AI Saw (Sanitized)</span>
          </div>
          <div className="bg-gray-900 border border-green-700 rounded p-3 font-mono text-sm">
            {message.sanitizedPrompt ? (
              <PlaceholderHighlighter text={message.sanitizedPrompt} />
            ) : (
              <span className="text-gray-400">No sanitized prompt available</span>
            )}
          </div>
        </div>
        
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-500 uppercase tracking-wider">
            <Shield className="w-4 h-4" />
            <span>Threat Report</span>
          </div>
          <div className="bg-gray-900 border border-amber-700 rounded p-3">
            {threatReport.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {threatReport.map((threat, idx) => (
                  <li key={idx} className="text-amber-500 flex items-center gap-2">
                    <span className="w-2 h-2 bg-amber-500 rounded-full"></span>
                    <span>Prevented {threat.count} {threat.type} Leak{threat.count > 1 ? 's' : ''}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-gray-400 text-sm">No threats detected</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function SensitiveTextHighlighter({ 
  text, 
  redactedItems 
}: { 
  text: string
  redactedItems: Array<{ type: string; value: string }>
}) {
  if (!text) return <span className="text-gray-400">No original prompt available</span>
  
  let highlightedText = text
  
  // Create a map of entity types to highlight
  const typesToHighlight = new Set(redactedItems.map(item => item.type))
  
  // Highlight developer secrets first (more specific patterns)
  if (typesToHighlight.has('STRIPE_SECRET_KEY') || typesToHighlight.has('STRIPE_PUBLIC_KEY')) {
    highlightedText = highlightedText.replace(
      /\b(sk_(?:live|test)_[a-zA-Z0-9]{24,})\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
    highlightedText = highlightedText.replace(
      /\b(pk_(?:live|test)_[a-zA-Z0-9]{24,})\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('OPENAI_API_KEY')) {
    highlightedText = highlightedText.replace(
      /\b(sk-(?:proj-)?[a-zA-Z0-9]{20,})\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('AWS_ACCESS_KEY')) {
    highlightedText = highlightedText.replace(
      /\b(AKIA[0-9A-Z]{16})\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('GITHUB_TOKEN')) {
    highlightedText = highlightedText.replace(
      /\b(gh[pour]_[a-zA-Z0-9]{36,})\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('PRIVATE_KEY_BLOCK') || typesToHighlight.has('SSH_PRIVATE_KEY')) {
    highlightedText = highlightedText.replace(
      /(-----BEGIN\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----[\s\S]*?-----END\s+(?:RSA|DSA|EC|OPENSSH|PRIVATE)\s+PRIVATE KEY-----)/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match.substring(0, 50)}...</span>`
    )
  }
  
  if (typesToHighlight.has('API_KEY') || typesToHighlight.has('SECRET_KEY')) {
    // Match API keys in code: const apiKey = "..." or api_key = "..."
    highlightedText = highlightedText.replace(
      /(?:const|let|var|api[_-]?key|secret[_-]?key)\s*[:=]\s*['"]([a-zA-Z0-9_\-]{20,})['"]/gi,
      (match, key) => match.replace(key, `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${key}</span>`)
    )
  }
  
  // Standard PII patterns
  if (typesToHighlight.has('EMAIL_ADDRESS')) {
    highlightedText = highlightedText.replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('PHONE_NUMBER')) {
    highlightedText = highlightedText.replace(
      /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('CREDIT_CARD')) {
    highlightedText = highlightedText.replace(
      /\b(?:\d{4}[-\s]?){3}\d{4}\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  if (typesToHighlight.has('IP_ADDRESS')) {
    highlightedText = highlightedText.replace(
      /\b(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\b/g,
      (match) => `<span class="bg-red-900/50 text-red-400 px-1 rounded font-mono">${match}</span>`
    )
  }
  
  return <span dangerouslySetInnerHTML={{ __html: highlightedText }} className="text-gray-100 whitespace-pre-wrap" />
}

function PlaceholderHighlighter({ text }: { text: string }) {
  if (!text || text.trim() === '') {
    return <span className="text-gray-400">No sanitized prompt available</span>
  }
  
  // Simple approach: split text and highlight placeholders
  const parts: Array<{ text: string; isPlaceholder: boolean }> = []
  const placeholderRegex = /<([A-Z_]+(?:_\d+)?)>/g
  let lastIndex = 0
  let match
  
  // Find all placeholders
  while ((match = placeholderRegex.exec(text)) !== null) {
    // Add text before placeholder
    if (match.index > lastIndex) {
      parts.push({ text: text.substring(lastIndex, match.index), isPlaceholder: false })
    }
    // Add placeholder
    parts.push({ text: match[0], isPlaceholder: true })
    lastIndex = match.index + match[0].length
  }
  
  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({ text: text.substring(lastIndex), isPlaceholder: false })
  }
  
  // If no placeholders found, just return the text
  if (parts.length === 0) {
    parts.push({ text, isPlaceholder: false })
  }
  
  return (
    <span className="text-gray-100 whitespace-pre-wrap font-mono text-sm">
      {parts.map((part, index) => {
        if (part.isPlaceholder) {
          return (
            <span
              key={index}
              className="bg-green-900/50 text-green-400 px-1 rounded font-bold font-mono"
            >
              {part.text}
            </span>
          )
        }
        // Escape HTML for non-placeholder text
        const escaped = part.text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;')
        return <span key={index} dangerouslySetInnerHTML={{ __html: escaped }} />
      })}
    </span>
  )
}
