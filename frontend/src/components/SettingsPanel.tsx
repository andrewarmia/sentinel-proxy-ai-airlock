import { Shield, AlertTriangle, Lock } from 'lucide-react'

interface SettingsPanelProps {
  paranoiaLevel: 'low' | 'medium' | 'high'
  setParanoiaLevel: (level: 'low' | 'medium' | 'high') => void
}

export default function SettingsPanel({ paranoiaLevel, setParanoiaLevel }: SettingsPanelProps) {
  const levels = [
    {
      value: 'low' as const,
      label: 'Low',
      description: 'Only scrubs Credit Cards, SSNs, and Passport numbers',
      icon: Shield,
      color: 'text-emerald-safe',
    },
    {
      value: 'medium' as const,
      label: 'Medium',
      description: 'Adds Names, Phone Numbers, Email Addresses, and IP Addresses',
      icon: AlertTriangle,
      color: 'text-amber-warn',
    },
    {
      value: 'high' as const,
      label: 'High',
      description: 'Maximum protection: Includes API Keys, Secrets, Tokens, and custom patterns',
      icon: Lock,
      color: 'text-red-500',
    },
  ]

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-100 mb-2">Security Settings</h1>
        <p className="text-gray-400">
          Configure the Paranoia Slider to adjust the level of data protection
        </p>
      </div>

      <div className="cyber-card mb-6">
        <h2 className="text-xl font-semibold text-gray-100 mb-4">Paranoia Level</h2>
        
        {/* Slider */}
        <div className="mb-6">
          <input
            type="range"
            min="0"
            max="2"
            value={levels.findIndex((l) => l.value === paranoiaLevel)}
            onChange={(e) => {
              const index = parseInt(e.target.value)
              setParanoiaLevel(levels[index].value)
            }}
            className="w-full h-2 bg-cyber-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-safe"
          />
          <div className="flex justify-between mt-2 text-xs text-gray-500">
            <span>Low</span>
            <span>Medium</span>
            <span>High</span>
          </div>
        </div>

        {/* Level Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {levels.map((level) => {
            const Icon = level.icon
            const isActive = paranoiaLevel === level.value
            return (
              <button
                key={level.value}
                onClick={() => setParanoiaLevel(level.value)}
                className={`p-4 rounded-lg border-2 transition-all duration-200 text-left ${
                  isActive
                    ? 'border-emerald-safe bg-emerald-safe/10'
                    : 'border-cyber-slate-700 bg-cyber-slate-800 hover:border-cyber-slate-600'
                }`}
              >
                <div className="flex items-center gap-3 mb-2">
                  <Icon className={`w-5 h-5 ${isActive ? level.color : 'text-gray-500'}`} />
                  <span className={`font-semibold ${isActive ? 'text-gray-100' : 'text-gray-400'}`}>
                    {level.label}
                  </span>
                  {isActive && (
                    <span className="ml-auto text-xs bg-emerald-safe text-cyber-slate-900 px-2 py-1 rounded">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-400">{level.description}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Information Section */}
      <div className="cyber-card">
        <h2 className="text-xl font-semibold text-gray-100 mb-4">How It Works</h2>
        <div className="space-y-4 text-gray-300">
          <div>
            <h3 className="font-semibold text-emerald-safe mb-2">1. Input Sanitization</h3>
            <p className="text-sm">
              Your prompts are analyzed using Microsoft Presidio to detect sensitive information
              based on your selected paranoia level.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-emerald-safe mb-2">2. Data Redaction</h3>
            <p className="text-sm">
              Detected sensitive data is replaced with placeholders before being sent to the AI
              provider. The original data is securely stored in a temporary session mapping.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-emerald-safe mb-2">3. Response Rehydration</h3>
            <p className="text-sm">
              When the AI response is received, the original sensitive data is seamlessly restored,
              so you never notice the difference, but the AI provider never saw your secrets.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

