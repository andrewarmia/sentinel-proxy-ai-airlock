import { useState, useEffect } from 'react'
import { MessageCircle, Settings, FileText, Plus, MessageSquare, X } from 'lucide-react'
import axios from 'axios'

interface SidebarProps {
  currentView: 'chat' | 'settings' | 'audit'
  setCurrentView: (view: 'chat' | 'settings' | 'audit') => void
  currentSessionId: string | null
  setCurrentSessionId: (id: string | null) => void
}

interface ChatSession {
  id: string
  title: string
  created_at: string
}

export default function Sidebar({ currentView, setCurrentView, currentSessionId, setCurrentSessionId }: SidebarProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (currentView === 'chat') {
      fetchSessions()
    }
  }, [currentView])
  
  // Listen for session refresh events
  useEffect(() => {
    const handleRefresh = () => {
      if (currentView === 'chat') {
        fetchSessions()
      }
    }
    
    window.addEventListener('refreshSessions', handleRefresh)
    
    // Also poll for updates every 2 seconds when in chat view (to catch title updates)
    const interval = setInterval(() => {
      if (currentView === 'chat') {
        fetchSessions()
      }
    }, 2000)
    
    return () => {
      window.removeEventListener('refreshSessions', handleRefresh)
      clearInterval(interval)
    }
  }, [currentView])

  const fetchSessions = async () => {
    try {
      const response = await axios.get('http://localhost:8000/sessions')
      setSessions(response.data)
    } catch (error) {
      console.error('Failed to fetch sessions:', error)
    }
  }

  const createNewSession = async () => {
    setIsLoading(true)
    try {
      const response = await axios.post('http://localhost:8000/sessions')
      setCurrentSessionId(response.data.id)
      await fetchSessions()
      setCurrentView('chat')
    } catch (error) {
      console.error('Failed to create session:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const deleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation() // Prevent triggering the session select
    try {
      await axios.delete(`http://localhost:8000/sessions/${sessionId}`)
      if (currentSessionId === sessionId) {
        setCurrentSessionId(null)
      }
      await fetchSessions()
    } catch (error) {
      console.error('Failed to delete session:', error)
    }
  }

  const menuItems = [
    { id: 'chat' as const, label: 'Chat', icon: MessageCircle },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
    { id: 'audit' as const, label: 'Audit Log', icon: FileText },
  ]

  return (
    <div className="w-64 bg-gray-900 border-r border-gray-800 flex flex-col fixed left-0 top-0 bottom-0">
      {/* Logo/Header */}
      <div className="p-4 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">S</span>
          </div>
          <div>
            <div className="text-sm font-semibold text-white">SentinelProxy</div>
            <div className="text-xs text-gray-400">AI Airlock</div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="p-3 border-b border-gray-800">
        <ul className="space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon
            const isActive = currentView === item.id
            return (
              <li key={item.id}>
                <button
                  onClick={() => setCurrentView(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-200 text-sm ${
                    isActive
                      ? 'bg-gray-800 text-white'
                      : 'text-gray-400 hover:text-white hover:bg-gray-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="font-medium">{item.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Chat Sessions (only show when in chat view) */}
      {currentView === 'chat' && (
        <div className="flex-1 overflow-y-auto">
          <div className="p-3">
            <button
              onClick={createNewSession}
              disabled={isLoading}
              className="w-full flex items-center gap-2 px-3 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed mb-4 text-sm font-medium border border-emerald-500/20"
            >
              <Plus className="w-4 h-4" />
              <span>New Chat</span>
            </button>
            
            {(() => {
              // Group sessions by time
              const now = new Date()
              const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
              const yesterday = new Date(today)
              yesterday.setDate(yesterday.getDate() - 1)
              const weekAgo = new Date(today)
              weekAgo.setDate(weekAgo.getDate() - 7)

              const todaySessions: ChatSession[] = []
              const yesterdaySessions: ChatSession[] = []
              const weekSessions: ChatSession[] = []
              const olderSessions: ChatSession[] = []

              sessions.forEach((session) => {
                const sessionDate = new Date(session.created_at)
                if (sessionDate >= today) {
                  todaySessions.push(session)
                } else if (sessionDate >= yesterday) {
                  yesterdaySessions.push(session)
                } else if (sessionDate >= weekAgo) {
                  weekSessions.push(session)
                } else {
                  olderSessions.push(session)
                }
              })

              const renderSessionGroup = (title: string, sessionList: ChatSession[]) => {
                if (sessionList.length === 0) return null
                return (
                  <div className="mb-4">
                    <div className="text-xs text-gray-500 uppercase tracking-wider mb-2 px-2 font-medium">
                      {title}
                    </div>
                    <div className="space-y-1">
                      {sessionList.map((session) => (
                        <div
                          key={session.id}
                          className={`group relative w-full px-3 py-2 rounded-lg transition-colors text-sm ${
                            currentSessionId === session.id
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'text-gray-400 hover:text-white hover:bg-gray-800'
                          }`}
                        >
                          <button
                            onClick={() => setCurrentSessionId(session.id)}
                            className="w-full text-left flex items-center gap-2"
                          >
                            <MessageSquare className="w-4 h-4 flex-shrink-0" />
                            <div className="flex-1 min-w-0">
                              <div className="truncate font-medium">{session.title}</div>
                            </div>
                          </button>
                          {/* Delete button - appears on hover */}
                          <button
                            onClick={(e) => deleteSession(session.id, e)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-red-500/20 rounded text-gray-400 hover:text-red-400"
                            title="Delete chat"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              }

              return (
                <>
                  {renderSessionGroup('Today', todaySessions)}
                  {renderSessionGroup('Yesterday', yesterdaySessions)}
                  {renderSessionGroup('Previous 7 Days', weekSessions)}
                  {renderSessionGroup('Older', olderSessions)}
                  {sessions.length === 0 && (
                    <div className="text-xs text-gray-500 px-3 py-2 text-center">
                      No chat history
                    </div>
                  )}
                </>
              )
            })()}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="p-3 border-t border-gray-800">
        <div className="text-xs text-gray-500 text-center">
          v1.0.0
        </div>
      </div>
    </div>
  )
}

