import { LiveServerMessage } from '@google/genai';
function test(msg: LiveServerMessage) {
    const text = msg.serverContent?.modelTurn?.parts?.[0]?.text;
}
