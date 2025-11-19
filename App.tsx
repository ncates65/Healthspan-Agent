import React, { useState } from 'react';
import AgentInterface from './components/AgentInterface';
import { HeartPulse, Info } from 'lucide-react';

export default function App() {
  const [showInfo, setShowInfo] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      
      {/* Header */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center px-6 justify-between sticky top-0 z-50">
        <div className="flex items-center gap-2 text-teal-600">
           <HeartPulse className="w-6 h-6" />
           <h1 className="text-xl font-bold tracking-tight text-slate-800">Healthspan AI</h1>
        </div>
        <button 
          onClick={() => setShowInfo(!showInfo)}
          className="text-slate-400 hover:text-teal-600 transition-colors"
        >
          <Info className="w-5 h-5" />
        </button>
      </header>

      {/* Info Banner */}
      {showInfo && (
        <div className="bg-teal-50 border-b border-teal-100 px-6 py-3 text-sm text-teal-800 flex justify-center text-center">
          <p>
            This demo uses Gemini 2.5 Flash Native Audio (Live API) for conversation and Gemini 2.5 Flash with Google Search Grounding for research.
          </p>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 py-6">
         <AgentInterface />
      </main>

    </div>
  );
}
