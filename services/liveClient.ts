import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { MODEL_NAME, SYSTEM_INSTRUCTION_GENERAL, SYSTEM_INSTRUCTION_MEDICAL, SAMPLE_RATE_INPUT, SAMPLE_RATE_OUTPUT } from '../constants';
import { AppMode } from '../types';

export class LiveClient {
  private ai: GoogleGenAI;
  private sessionPromise: Promise<any> | null = null;
  private inputAudioContext: AudioContext | null = null;
  private outputAudioContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private outputNode: GainNode | null = null;
  private nextStartTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  
  // PTT State
  private isMicActive = false;
  private silenceFramesRemaining = 0;
  
  public onLog: (text: string, speaker: 'user' | 'ai', logId: string, isCumulative: boolean) => void = () => {};
  private currentLogIdUser = Math.random().toString(36).substring(7);
  private currentLogIdAi = Math.random().toString(36).substring(7);
  public onAudioLevel: (level: number) => void = () => {};
  public onSpeakingStateChange: (isSpeaking: boolean) => void = () => {};
  public onError: (error: string) => void = () => {};
  public onClose: () => void = () => {};

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY as string });
  }

  setMicActive(active: boolean) {
    this.isMicActive = active;
    if (active) {
        // Reset log IDs to guarantee a new message on each PTT press
        this.currentLogIdUser = Math.random().toString(36).substring(7);
        this.currentLogIdAi = Math.random().toString(36).substring(7);
    } else {
        // Send turn complete signal to tell the AI we finished speaking
        if (this.sessionPromise) {
            this.sessionPromise.then(session => {
                if (typeof session.sendRealtimeInput === 'function') {
                    session.sendRealtimeInput({ audioStreamEnd: true });
                } else {
                    this.silenceFramesRemaining = 6;
                }
            }).catch(console.error);
        }
    }
  }

  async connect(mode: AppMode) {
    try {
      this.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_INPUT });
      this.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: SAMPLE_RATE_OUTPUT });
      this.outputNode = this.outputAudioContext.createGain();
      this.outputNode.connect(this.outputAudioContext.destination);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      const instruction = mode === AppMode.MEDICAL ? SYSTEM_INSTRUCTION_MEDICAL : SYSTEM_INSTRUCTION_GENERAL;

      this.sessionPromise = this.ai.live.connect({
        model: MODEL_NAME,
        callbacks: {
          onopen: this.handleOpen.bind(this, stream),
          onmessage: this.handleMessage.bind(this),
          onerror: (e: ErrorEvent) => {
            console.error('Session error', e);
            this.onError('Connection error');
          },
          onclose: (e: CloseEvent) => {
            console.log('Session closed', e);
            this.onClose();
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: instruction,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      });
    } catch (err) {
      console.error(err);
      this.onError('Failed to initialize audio or connection');
      throw err;
    }
  }

  async disconnect() {
    if (this.sessionPromise) {
       // Ideally close session here
    }
    
    if (this.inputSource) this.inputSource.disconnect();
    if (this.processor) this.processor.disconnect();
    if (this.inputAudioContext) await this.inputAudioContext.close();
    if (this.outputAudioContext) await this.outputAudioContext.close();
    
    this.sources.forEach(s => s.stop());
    this.sources.clear();
    
    this.sessionPromise = null;
    this.onClose();
  }

  private handleOpen(stream: MediaStream) {
    console.log('Session opened');
    if (!this.inputAudioContext) return;

    this.inputSource = this.inputAudioContext.createMediaStreamSource(stream);
    this.processor = this.inputAudioContext.createScriptProcessor(4096, 1, 1);

    this.processor.onaudioprocess = (e) => {
      // PTT Gating Logic
      if (!this.isMicActive && this.silenceFramesRemaining <= 0) return;

      let inputData = e.inputBuffer.getChannelData(0);

      if (!this.isMicActive) {
          // Send silence to trigger backend VAD
          inputData = new Float32Array(inputData.length);
          this.silenceFramesRemaining--;
      }
      
      let sum = 0;
      for(let i=0; i<inputData.length; i++) sum += inputData[i] * inputData[i];
      const rms = Math.sqrt(sum / inputData.length);
      this.onAudioLevel(rms * 100); 

      const pcmBlob = this.createBlob(inputData);
      
      if (this.sessionPromise) {
        this.sessionPromise.then(session => {
          session.sendRealtimeInput({ audio: pcmBlob });
        }).catch(console.error);
      }
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.inputAudioContext.destination);
  }

  private async handleMessage(message: LiveServerMessage) {
    if (message.serverContent?.inputTranscription) {
        // Is it cumulative or partial? The API usually sends pieces or cumulative? 
        // We will assume pieces and let App.tsx concatenate, OR we can pass it to App.tsx
        this.onLog(message.serverContent.inputTranscription.text || '', 'user', this.currentLogIdUser, false);
        if (message.serverContent.inputTranscription.finished) {
            this.currentLogIdUser = Math.random().toString(36).substring(7);
        }
    }
    if (message.serverContent?.outputTranscription) {
        this.onLog(message.serverContent.outputTranscription.text || '', 'ai', this.currentLogIdAi, false);
        if (message.serverContent.outputTranscription.finished) {
            this.currentLogIdAi = Math.random().toString(36).substring(7);
        }
    }

    if (message.serverContent?.turnComplete) {
        this.currentLogIdUser = Math.random().toString(36).substring(7);
        this.currentLogIdAi = Math.random().toString(36).substring(7);
    }

    const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
    if (base64Audio && this.outputAudioContext && this.outputNode) {
        this.onSpeakingStateChange(true);
        this.nextStartTime = Math.max(this.nextStartTime, this.outputAudioContext.currentTime);
        
        const audioBytes = this.decode(base64Audio);
        const audioBuffer = await this.decodeAudioData(audioBytes, this.outputAudioContext, SAMPLE_RATE_OUTPUT, 1);
        
        const source = this.outputAudioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(this.outputNode);
        source.addEventListener('ended', () => {
            this.sources.delete(source);
            if (this.sources.size === 0) {
                this.onSpeakingStateChange(false);
            }
        });
        
        source.start(this.nextStartTime);
        this.nextStartTime += audioBuffer.duration;
        this.sources.add(source);
    }

    if (message.serverContent?.interrupted) {
        this.sources.forEach(s => {
            try { s.stop(); } catch(e){}
        });
        this.sources.clear();
        this.nextStartTime = 0;
        this.onSpeakingStateChange(false);
    }
  }

  private createBlob(data: Float32Array) {
    const l = data.length;
    const int16 = new Int16Array(l);
    for (let i = 0; i < l; i++) {
      int16[i] = data[i] * 32768;
    }
    const bytes = new Uint8Array(int16.buffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    const b64 = btoa(binary);

    return {
      data: b64,
      mimeType: `audio/pcm;rate=${SAMPLE_RATE_INPUT}`,
    };
  }

  private decode(base64: string) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  }

  private async decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number) {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

    for (let channel = 0; channel < numChannels; channel++) {
      const channelData = buffer.getChannelData(channel);
      for (let i = 0; i < frameCount; i++) {
        channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
      }
    }
    return buffer;
  }
}