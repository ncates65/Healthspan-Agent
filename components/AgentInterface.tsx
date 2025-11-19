import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { Mic, MicOff, Loader2, Radio } from 'lucide-react';
import { AgentState, NewsItem } from '../types';
import { createPCM16Blob, decodeAudioData } from '../services/audioUtils';
import { performSearch, searchToolDeclaration } from '../services/geminiService';
import WaveVisualizer from './WaveVisualizer';
import NewsCard from './NewsCard';

const SAMPLE_RATE_IN = 16000;
const SAMPLE_RATE_OUT = 24000;

const AgentInterface: React.FC = () => {
  const [state, setState] = useState<AgentState>(AgentState.IDLE);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [isConnected, setIsConnected] = useState(false);

  // Refs for audio handling to avoid closure staleness
  const audioContextInRef = useRef<AudioContext | null>(null);
  const audioContextOutRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sessionPromiseRef = useRef<Promise<any> | null>(null);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  
  // Effect to handle cleanup on unmount
  useEffect(() => {
    return () => {
      cleanup();
    };
  }, []);

  const cleanup = () => {
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioContextInRef.current) {
      audioContextInRef.current.close();
      audioContextInRef.current = null;
    }
    if (audioContextOutRef.current) {
      audioContextOutRef.current.close();
      audioContextOutRef.current = null;
    }
    
    // Stop all playing sources
    sourcesRef.current.forEach(source => {
        try { source.stop(); } catch(e) {}
    });
    sourcesRef.current.clear();
    
    setIsConnected(false);
    setState(AgentState.IDLE);
  };

  const toggleConnection = async () => {
    if (isConnected) {
      // We need to close the session nicely if possible, but Live API 
      // doesn't expose a clean .close() on the session object easily in all docs,
      // but standard practice is to just cut the connection/context.
      cleanup();
      return;
    }

    try {
      setState(AgentState.CONNECTING);
      await startSession();
      setIsConnected(true);
      setState(AgentState.LISTENING);
    } catch (error) {
      console.error("Connection failed", error);
      setState(AgentState.ERROR);
      setTimeout(() => setState(AgentState.IDLE), 3000);
    }
  };

  const startSession = async () => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    // Setup Audio Contexts
    audioContextInRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_IN });
    audioContextOutRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_OUT });
    
    const mediaStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        sampleRate: SAMPLE_RATE_IN
      } 
    });
    streamRef.current = mediaStream;

    const config = {
      model: 'gemini-2.5-flash-native-audio-preview-09-2025',
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: `You are a helpful and knowledgeable Healthspan AI Agent. 
        Your goal is to have natural voice conversations about longevity, health, and medical research.
        When a user asks about specific news, research, or facts that might be dynamic, YOU MUST use the 'searchHealthNews' tool.
        Speak naturally, but be concise. When you use the tool, summarize the findings clearly for audio output.`,
        tools: [{ functionDeclarations: [searchToolDeclaration] }],
      },
    };

    const sessionPromise = ai.live.connect({
      ...config,
      callbacks: {
        onopen: () => {
          console.log("Session opened");
          // Start Input Streaming
          if (!audioContextInRef.current || !streamRef.current) return;
          
          const source = audioContextInRef.current.createMediaStreamSource(streamRef.current);
          const processor = audioContextInRef.current.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (e) => {
            const inputData = e.inputBuffer.getChannelData(0);
            const pcmBlob = createPCM16Blob(inputData);
            
            sessionPromiseRef.current?.then(session => {
              session.sendRealtimeInput({ media: pcmBlob });
            });
          };

          source.connect(processor);
          processor.connect(audioContextInRef.current.destination);
        },
        onmessage: async (msg: LiveServerMessage) => {
          await handleServerMessage(msg);
        },
        onclose: () => {
          console.log("Session closed");
          cleanup();
        },
        onerror: (err) => {
          console.error("Session error", err);
          setState(AgentState.ERROR);
        }
      }
    });

    sessionPromiseRef.current = sessionPromise;
  };

  const handleServerMessage = async (message: LiveServerMessage) => {
    // 1. Handle Function Calling
    if (message.toolCall) {
      setState(AgentState.SEARCHING);
      for (const fc of message.toolCall.functionCalls) {
        if (fc.name === 'searchHealthNews') {
          const query = (fc.args as any).query;
          console.log("Executing Search Tool for:", query);

          // Execute Search
          const result = await performSearch(query);

          // Update UI with the news card
          const newItem: NewsItem = {
            id: Math.random().toString(36).substr(2, 9),
            query,
            timestamp: Date.now(),
            summary: result.text.substring(0, 150) + "...", // Brief preview for card
            sources: result.groundingChunks.map(c => ({
              title: c.web?.title || 'Web Source',
              uri: c.web?.uri || '#'
            })).filter(s => s.uri !== '#')
          };

          setNewsItems(prev => [newItem, ...prev]);
          
          // Send response back to model
          sessionPromiseRef.current?.then(session => {
             session.sendToolResponse({
               functionResponses: {
                 id: fc.id,
                 name: fc.name,
                 response: { result: result.text } // Give the full text to the model to summarize/speak
               }
             });
          });
        }
      }
      setState(AgentState.SPEAKING); // Assuming it will speak after tool usage
    }

    // 2. Handle Audio Output
    const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
    if (audioData && audioContextOutRef.current) {
      setState(AgentState.SPEAKING);
      
      const ctx = audioContextOutRef.current;
      // Sync timing
      nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
      
      const buffer = await decodeAudioData(audioData, ctx, SAMPLE_RATE_OUT);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      
      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += buffer.duration;
      
      sourcesRef.current.add(source);
      source.onended = () => {
        sourcesRef.current.delete(source);
        if (sourcesRef.current.size === 0) {
            // Heuristic reset to listening if audio queue is empty
            // In a real app we might wait for turnComplete, but streaming is continuous
            setState(AgentState.LISTENING); 
        }
      };
    }

    // 3. Handle Interruptions
    if (message.serverContent?.interrupted) {
      console.log("Interrupted by user");
      sourcesRef.current.forEach(s => s.stop());
      sourcesRef.current.clear();
      nextStartTimeRef.current = 0;
      setState(AgentState.LISTENING);
    }
    
    // 4. Handle Turn Complete (Optional for logic, good for debugging)
    if (message.serverContent?.turnComplete) {
       // Could trigger specific UI states here
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-4rem)] gap-6 p-4 max-w-7xl mx-auto">
      
      {/* Left Panel: Interaction */}
      <div className="flex-1 flex flex-col bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden relative">
        
        {/* Status Bar */}
        <div className="absolute top-6 left-0 right-0 flex justify-center z-10">
             <div className={`px-4 py-1.5 rounded-full text-xs font-semibold tracking-wider flex items-center gap-2 transition-colors duration-300 ${
               state === AgentState.ERROR ? 'bg-red-100 text-red-600' :
               state === AgentState.SEARCHING ? 'bg-indigo-100 text-indigo-600' :
               isConnected ? 'bg-teal-50 text-teal-600' : 'bg-slate-100 text-slate-500'
             }`}>
                <div className={`w-2 h-2 rounded-full ${
                  state === AgentState.LISTENING ? 'bg-teal-500 animate-pulse' : 
                  state === AgentState.SPEAKING ? 'bg-green-500' :
                  state === AgentState.SEARCHING ? 'bg-indigo-500 animate-bounce' :
                  'bg-slate-400'
                }`} />
                {state}
             </div>
        </div>

        {/* Main Visual Area */}
        <div className="flex-1 flex items-center justify-center bg-gradient-to-b from-slate-50 to-white relative">
            {/* Rings Animation */}
            {isConnected && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                    <div className={`absolute w-64 h-64 border border-teal-100 rounded-full transition-all duration-1000 ${state === AgentState.SPEAKING ? 'scale-150 opacity-50' : 'scale-100 opacity-20'}`} />
                    <div className={`absolute w-96 h-96 border border-teal-50 rounded-full transition-all duration-1000 delay-100 ${state === AgentState.SPEAKING ? 'scale-125 opacity-40' : 'scale-100 opacity-10'}`} />
                </div>
            )}

            <div className="text-center z-10 px-8">
               <div className="mb-8">
                  <h2 className="text-3xl font-bold text-slate-800 mb-2">Healthspan Agent</h2>
                  <p className="text-slate-500">Talk to me about longevity research.</p>
               </div>
               
               {/* Visualizer */}
               <div className="h-32 w-full flex items-center justify-center mb-8">
                  <WaveVisualizer 
                    isActive={isConnected} 
                    isSpeaking={state === AgentState.SPEAKING || state === AgentState.LISTENING}
                    color={state === AgentState.SEARCHING ? '#6366f1' : '#0d9488'}
                  />
               </div>
            </div>
        </div>

        {/* Control Bar */}
        <div className="bg-white p-8 pb-12 flex justify-center border-t border-slate-50">
            <button
              onClick={toggleConnection}
              disabled={state === AgentState.CONNECTING}
              className={`
                relative w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-all duration-300
                ${isConnected 
                  ? 'bg-red-50 text-red-500 hover:bg-red-100 border-2 border-red-100' 
                  : 'bg-teal-600 text-white hover:bg-teal-700 hover:shadow-teal-200/50 shadow-teal-200/30'
                }
              `}
            >
              {state === AgentState.CONNECTING ? (
                 <Loader2 className="w-8 h-8 animate-spin" />
              ) : isConnected ? (
                 <MicOff className="w-8 h-8" />
              ) : (
                 <Mic className="w-8 h-8" />
              )}
            </button>
        </div>
      </div>

      {/* Right Panel: Feed */}
      <div className="w-full lg:w-[400px] flex flex-col bg-slate-50 rounded-3xl border border-slate-200 overflow-hidden">
         <div className="p-6 bg-white border-b border-slate-100 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <Radio className="w-5 h-5 text-teal-600" />
              <h3 className="font-semibold text-slate-800">Live Research Feed</h3>
            </div>
            <span className="text-xs font-medium bg-slate-100 text-slate-500 px-2 py-1 rounded">
              {newsItems.length} Results
            </span>
         </div>
         
         <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
            {newsItems.length === 0 ? (
               <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center p-8">
                  <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                    <Radio className="w-8 h-8 opacity-20" />
                  </div>
                  <p className="text-sm">Ask questions like<br/>"What's the latest on NAD+?"<br/>to see research here.</p>
               </div>
            ) : (
               newsItems.map(item => (
                  <NewsCard key={item.id} item={item} />
               ))
            )}
         </div>
      </div>

    </div>
  );
};

export default AgentInterface;
