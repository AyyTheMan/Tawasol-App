import React, { useState, useEffect, useRef } from 'react';
import { Mic, Zap, Stethoscope, WifiOff, Globe, RotateCcw, Activity, ShieldCheck, HeartPulse } from 'lucide-react';
import { LiveClient } from './services/liveClient';
import { ConnectionState, LogEntry, AppMode } from './types';

const App: React.FC = () => {
  // State
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [mode, setMode] = useState<AppMode>(AppMode.GENERAL);
  const [isRecording, setIsRecording] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  // Logic Refs
  const liveClient = useRef<LiveClient>(new LiveClient());
  const logsEndRef = useRef<HTMLDivElement>(null);

  // --- Event Handling ---

  // Initialize Network Listener
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initialize Client Callbacks
  useEffect(() => {
    const client = liveClient.current;

    client.onLog = (text, speaker, logId) => {
      setLogs(prev => {
        const existingLogIndex = prev.findIndex(l => l.id === logId);
        if (existingLogIndex >= 0) {
            const existingLog = prev[existingLogIndex];
            // If text starts with existing log text, it's cumulative. Otherwise append.
            let newText = text;
            if (existingLog.text && text.startsWith(existingLog.text)) {
                newText = text;
            } else if (existingLog.text && existingLog.text.startsWith(text)) {
                newText = existingLog.text;
            } else {
                const addSpace = existingLog.text.endsWith(' ') || text.startsWith(' ') ? '' : ' ';
                newText = existingLog.text + addSpace + text;
            }

            const newLogs = [...prev];
            newLogs[existingLogIndex] = { ...existingLog, text: newText, timestamp: Date.now() };
            return newLogs;
        } else {
            return [...prev, {
                id: logId,
                timestamp: Date.now(),
                speaker,
                text,
            }];
        }
      });
    };

    client.onSpeakingStateChange = (speaking) => {
      setIsAiSpeaking(speaking);
    };

    client.onError = () => setConnectionState(ConnectionState.ERROR);
    client.onClose = () => setConnectionState(ConnectionState.DISCONNECTED);

    // Auto-scroll logic
    if (logsEndRef.current) {
        logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  // Scroll on log update
  useEffect(() => {
     logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs, isAiSpeaking]);


  // --- Actions ---

  const connect = async (selectedMode: AppMode) => {
    setConnectionState(ConnectionState.CONNECTING);
    try {
      await liveClient.current.disconnect(); // Ensure clean slate
      await liveClient.current.connect(selectedMode);
      setConnectionState(ConnectionState.CONNECTED);
    } catch (e) {
      setConnectionState(ConnectionState.ERROR);
    }
  };

  const toggleMode = async () => {
    const newMode = mode === AppMode.GENERAL ? AppMode.MEDICAL : AppMode.GENERAL;
    setMode(newMode);
    // Reconnect to update system prompt
    if (connectionState === ConnectionState.CONNECTED) {
       await connect(newMode);
       setLogs(prev => [...prev, {
           id: 'sys', 
           timestamp: Date.now(), 
           speaker: 'system', 
           text: newMode === AppMode.MEDICAL ? 'MEDICAL PROTOCOL ACTIVATED' : 'STANDARD PROTOCOL ACTIVE' 
       }]);
    }
  };

  // Push-to-Talk Logic
  const startRecording = () => {
    if (connectionState !== ConnectionState.CONNECTED) {
        if (connectionState === ConnectionState.DISCONNECTED) connect(mode);
        return; 
    }
    
    // Haptic Feedback (User Story A.2)
    if (navigator.vibrate) navigator.vibrate(50);
    
    setIsRecording(true);
    liveClient.current.setMicActive(true);
  };

  const stopRecording = () => {
    if (!isRecording) return;
    
    // Haptic Feedback
    if (navigator.vibrate) navigator.vibrate(20);

    setIsRecording(false);
    liveClient.current.setMicActive(false);
    
    // Log usage timestamp (User Story D.10)
    console.log(`[USAGE LOG] PTT Event at ${new Date().toISOString()}`);
  };

  // --- UI Renders ---

  return (
    <div className={`h-screen w-full flex flex-col font-sans overflow-hidden transition-colors duration-500 ${
        mode === AppMode.MEDICAL ? 'bg-red-50' : 'bg-tawasol-950'
    }`}>
      
      {/* 1. Top Status Bar */}
      <div className="flex-none p-4 flex justify-between items-center bg-white/80 border-b border-tawasol-800 backdrop-blur-md z-20">
        <div className="flex items-center gap-2">
            <div className={`p-2 rounded-lg ${mode === AppMode.MEDICAL ? 'bg-red-600 text-white' : 'bg-tawasol-500 text-white'}`}>
                {mode === AppMode.MEDICAL ? <HeartPulse size={20} /> : <ShieldCheck size={20} />}
            </div>
            <div>
                <h1 className="font-bold text-tawasol-text leading-none">TAWASOL</h1>
                <p className="text-[10px] text-tawasol-textLight font-mono mt-1">
                    {mode === AppMode.MEDICAL ? 'MEDICAL PRIORITY' : 'HOLY SITES UNIT'}
                </p>
            </div>
        </div>

        <div className="flex items-center gap-3">
             <button 
                onClick={toggleMode}
                className={`flex items-center gap-2 px-3 py-2 rounded-full text-xs font-bold transition-all border ${
                    mode === AppMode.MEDICAL 
                    ? 'bg-red-100 border-red-200 text-red-700' 
                    : 'bg-white border-tawasol-700 text-tawasol-textLight hover:bg-tawasol-900'
                }`}
            >
                {mode === AppMode.MEDICAL ? 'EXIT MED MODE' : 'MED MODE'}
            </button>
            <div className={`h-3 w-3 rounded-full ${isOnline ? 'bg-tawasol-500' : 'bg-red-500 animate-pulse'}`} />
        </div>
      </div>

      {/* 2. Offline Banner (User Story D.9) */}
      {!isOnline && (
        <div className="bg-red-600 text-white text-center py-2 font-bold animate-pulse flex justify-center items-center gap-2">
            <WifiOff size={18} /> OFFLINE - SWITCH TO MANUAL
        </div>
      )}

      {/* 3. Transcription/History Area (User Story B.6) */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-6 relative transition-colors duration-300 ${isAiSpeaking ? 'bg-tawasol-gold/10 animate-flash-yellow' : ''}`}>
        
        {logs.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-tawasol-textLight/70">
                <Globe size={64} strokeWidth={1} />
                <p className="mt-4 text-sm font-mono text-center max-w-[200px]">
                    Press and hold button to speak to pilgrims.
                </p>
            </div>
        )}

        {logs.map((log) => (
            <div key={log.id} className={`flex flex-col ${log.speaker === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[90%] p-4 rounded-2xl text-lg font-medium shadow-sm border ${
                    log.speaker === 'user' 
                    ? 'bg-tawasol-800 border-tawasol-700 text-tawasol-text rounded-tr-sm' 
                    : log.speaker === 'system'
                    ? 'bg-transparent border-transparent text-xs font-mono text-tawasol-textLight text-center w-full shadow-none'
                    : `border-l-4 rounded-tl-sm text-tawasol-text ${mode === AppMode.MEDICAL ? 'bg-white border-y-red-100 border-r-red-100 border-l-red-500' : 'bg-white border-y-tawasol-700 border-r-tawasol-700 border-l-tawasol-gold'}`
                }`}>
                    {log.speaker === 'ai' && (
                        <div className="flex items-center gap-2 text-tawasol-gold text-xs font-bold uppercase tracking-wider mb-2">
                            <RotateCcw size={12} /> Translated
                        </div>
                    )}
                    {/* User Story B.6: Large text for verification */}
                    <span className={log.speaker === 'ai' ? 'text-2xl leading-tight' : 'text-base'}>
                        {log.text}
                    </span>
                </div>
            </div>
        ))}
        <div ref={logsEndRef} className="h-12" />
      </div>

      {/* 4. Controls & PTT Area (User Story A.1, A.3) */}
      <div className="flex-none bg-white/80 border-t border-tawasol-800 backdrop-blur-lg">
        
        {/* Quick Settings Bar (User Story C.7) */}
        <div className="flex justify-between items-center px-6 py-3 border-b border-tawasol-800">
            <button className="text-tawasol-textLight text-xs font-mono flex items-center gap-2">
                <Activity size={14} /> {connectionState}
            </button>
            <div className="flex gap-2">
                <span className="text-xs font-bold text-tawasol-gold">AUTO-DETECT</span>
                <span className="text-xs text-tawasol-textLight">↔</span>
                <span className="text-xs font-bold text-tawasol-text">ARABIC</span>
            </div>
        </div>

        {/* The Big Button */}
        <div className="p-4 pb-8 w-full flex justify-center">
            <button
                className={`
                    noselect relative w-full max-w-md aspect-square max-h-[40vh] rounded-[3rem] 
                    flex flex-col items-center justify-center gap-4 transition-transform duration-100
                    shadow-[0_10px_40px_-10px_rgba(0,0,0,0.5)]
                    ${isRecording 
                        ? 'scale-95 bg-tawasol-gold text-white shadow-[inset_0_4px_20px_rgba(0,0,0,0.1)]' 
                        : mode === AppMode.MEDICAL 
                            ? 'bg-gradient-to-br from-red-500 to-red-600 text-white hover:brightness-105' 
                            : 'bg-gradient-to-br from-tawasol-400 to-tawasol-500 text-white hover:brightness-105 shadow-tawasol-500/20'
                    }
                    ${connectionState !== ConnectionState.CONNECTED && connectionState !== ConnectionState.DISCONNECTED ? 'opacity-50 cursor-not-allowed' : ''}
                `}
                
                // Mouse Events for Desktop Testing
                onMouseDown={startRecording}
                onMouseUp={stopRecording}
                onMouseLeave={stopRecording}

                // Touch Events for Mobile (User Story A.1)
                onTouchStart={(e) => { e.preventDefault(); startRecording(); }}
                onTouchEnd={(e) => { e.preventDefault(); stopRecording(); }}
            >
                {/* Visual Rings */}
                {isRecording && (
                    <div className="absolute inset-0 rounded-[3rem] border-4 border-white/30 animate-ping" />
                )}

                {connectionState === ConnectionState.CONNECTING ? (
                    <Zap className="animate-pulse" size={64} />
                ) : mode === AppMode.MEDICAL ? (
                    <Stethoscope size={64} strokeWidth={1.5} />
                ) : (
                    <Mic size={64} strokeWidth={1.5} />
                )}

                <div className="text-center">
                    <div className="text-2xl font-bold tracking-tight">
                        {connectionState === ConnectionState.DISCONNECTED 
                            ? "TAP TO CONNECT" 
                            : isRecording 
                                ? "LISTENING..." 
                                : "HOLD TO SPEAK"
                        }
                    </div>
                    {connectionState === ConnectionState.CONNECTED && (
                        <div className="text-xs font-mono opacity-90 mt-2 text-white">
                           {mode === AppMode.MEDICAL ? 'MEDIC CHANNEL OPEN' : 'SECURE CHANNEL OPEN'}
                        </div>
                    )}
                </div>
            </button>
        </div>
      </div>

    </div>
  );
};

export default App;