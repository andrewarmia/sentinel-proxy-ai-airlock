import { useState, useEffect } from 'react'
import { Shield, AlertTriangle, Clock, TrendingUp } from 'lucide-react'

interface AuditLogEntry {
  timestamp: string
  redacted_items: Array<{ type: string; value: string }>
  threats_prevented: number
  paranoia_level: string
}

export default function AuditDashboard() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [stats, setStats] = useState({
    requests_processed: 0,
    threats_prevented: 0,
  })
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    fetchAuditData()
    const interval = setInterval(fetchAuditData, 5000)
    return () => clearInterval(interval)
  }, [])

  const fetchAuditData = async () => {
    try {
      const [logsResponse, statsResponse] = await Promise.all([
        fetch('http://localhost:8000/audit?limit=50'),
        fetch('http://localhost:8000/stats'),
      ])

      const logsData = await logsResponse.json()
      const statsData = await statsResponse.json()

      setLogs(logsData.logs || [])
      setStats(statsData)
      setIsLoading(false)
    } catch (error) {
      console.error('Failed to fetch audit data:', error)
      setIsLoading(false)
    }
  }

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp)
    return date.toLocaleString()
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-100 mb-2">Audit Dashboard</h1>
        <p className="text-gray-400">Monitor all security events and redactions</p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="cyber-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-gray-400 text-sm font-medium">Requests Processed</h3>
            <TrendingUp className="w-5 h-5 text-emerald-safe" />
          </div>
          <div className="text-3xl font-bold text-emerald-safe">{stats.requests_processed}</div>
          <div className="text-xs text-gray-500 mt-2">Total interactions secured</div>
        </div>

        <div className="cyber-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-gray-400 text-sm font-medium">Threats Prevented</h3>
            <Shield className="w-5 h-5 text-amber-warn" />
          </div>
          <div className="text-3xl font-bold text-amber-warn">{stats.threats_prevented}</div>
          <div className="text-xs text-gray-500 mt-2">Sensitive data redacted</div>
        </div>

        <div className="cyber-card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-gray-400 text-sm font-medium">Success Rate</h3>
            <AlertTriangle className="w-5 h-5 text-emerald-safe" />
          </div>
          <div className="text-3xl font-bold text-emerald-safe">
            {stats.requests_processed > 0
              ? Math.round(
                  ((stats.requests_processed - stats.threats_prevented) / stats.requests_processed) * 100
                )
              : 100}
            %
          </div>
          <div className="text-xs text-gray-500 mt-2">Clean requests</div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="cyber-card">
        <h2 className="text-xl font-semibold text-gray-100 mb-4">Recent Redactions</h2>
        
        {isLoading ? (
          <div className="text-center py-8 text-gray-400">Loading audit logs...</div>
        ) : logs.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <Shield className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>No audit logs yet. Start chatting to see security events.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-cyber-slate-800">
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-400">Timestamp</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-400">Threats</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-400">Redacted Items</th>
                  <th className="text-left py-3 px-4 text-sm font-semibold text-gray-400">Paranoia Level</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, index) => (
                  <tr
                    key={index}
                    className="border-b border-cyber-slate-800 hover:bg-cyber-slate-800/50 transition-colors"
                  >
                    <td className="py-3 px-4 text-sm text-gray-300">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-gray-500" />
                        {formatTimestamp(log.timestamp)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {log.threats_prevented > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-warn/20 text-amber-warn text-xs font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {log.threats_prevented}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-500">None</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {log.redacted_items && log.redacted_items.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {log.redacted_items.map((item, idx) => (
                            <span
                              key={idx}
                              className="inline-block px-2 py-1 rounded bg-amber-warn/20 text-amber-warn text-xs"
                            >
                              {item.type}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-500">None</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs text-gray-400 capitalize">{log.paranoia_level}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

