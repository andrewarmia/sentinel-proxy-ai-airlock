import { useState, useEffect } from 'react'
import Sidebar from './components/Sidebar'
import ChatInterface from './components/ChatInterface'
import SettingsPanel from './components/SettingsPanel'
import AuditDashboard from './components/AuditDashboard'
import { MessageCircle, Settings, Shield, Activity } from 'lucide-react'

type View = 'chat' | 'settings' | 'audit'

interface Stats {
  requests_processed: number
  threats_prevented: number
  threats_prevented_today?: number
  recent_redactions: any[]
}

function App() {
  const [currentView, setCurrentView] = useState<View>('chat')
  const [paranoiaLevel, setParanoiaLevel] = useState<'low' | 'medium' | 'high'>('high')
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats>({
    requests_processed: 0,
    threats_prevented: 0,
    recent_redactions: []
  })
  const [securityStatus, setSecurityStatus] = useState<'safe' | 'warning' | 'alert'>('safe')

  useEffect(() => {
    // Fetch initial stats
    fetchStats()
    // Poll for stats updates every 5 seconds
    const interval = setInterval(fetchStats, 5000)
    return () => clearInterval(interval)
  }, [])

  const fetchStats = async () => {
    try {
      const response = await fetch('http://localhost:8000/stats')
      const data = await response.json()
      setStats(data)
      
      // Update security status based on threats
      if (data.threats_prevented > 10) {
        setSecurityStatus('alert')
      } else if (data.threats_prevented > 0) {
        setSecurityStatus('warning')
      } else {
        setSecurityStatus('safe')
      }
    } catch (error) {
      console.error('Failed to fetch stats:', error)
    }
  }

  const getStatusColor = () => {
    switch (securityStatus) {
      case 'safe':
        return 'text-emerald-safe'
      case 'warning':
        return 'text-amber-warn'
      case 'alert':
        return 'text-red-500'
      default:
        return 'text-emerald-safe'
    }
  }

  const getStatusIcon = () => {
    switch (securityStatus) {
      case 'safe':
        return <Shield className="w-5 h-5" />
      case 'warning':
        return <Activity className="w-5 h-5" />
      case 'alert':
        return <Shield className="w-5 h-5" />
      default:
        return <Shield className="w-5 h-5" />
    }
  }

  return (
    <div className="flex h-screen bg-gray-900 overflow-hidden">
      <Sidebar 
        currentView={currentView} 
        setCurrentView={setCurrentView}
        currentSessionId={currentSessionId}
        setCurrentSessionId={setCurrentSessionId}
      />
      
      <div className="flex-1 flex flex-col bg-gray-900 overflow-hidden">
        {/* Main Content Area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {currentView === 'chat' && (
            <div className="ml-64 h-full">
              <ChatInterface 
                paranoiaLevel={paranoiaLevel} 
                onStatsUpdate={fetchStats}
                sessionId={currentSessionId}
                onSessionIdChange={setCurrentSessionId}
                stats={stats}
                setParanoiaLevel={setParanoiaLevel}
              />
            </div>
          )}
          {currentView === 'settings' && (
            <SettingsPanel paranoiaLevel={paranoiaLevel} setParanoiaLevel={setParanoiaLevel} />
          )}
          {currentView === 'audit' && <AuditDashboard />}
        </div>
      </div>
    </div>
  )
}

export default App

