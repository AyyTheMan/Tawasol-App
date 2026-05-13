import { GoogleGenAI } from '@google/genai';
type TT = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;
const k: keyof TT = 'sendClientContent';
