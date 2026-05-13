import React, { useEffect, useRef } from 'react';

interface VisualizerProps {
  isActive: boolean;
  level: number; // 0 - 100
}

const Visualizer: React.FC<VisualizerProps> = ({ isActive, level }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let offset = 0;

    const draw = () => {
      // Resize to match display size
      if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
      }

      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      if (!isActive) {
         // Flat line if inactive
         ctx.beginPath();
         ctx.moveTo(0, height / 2);
         ctx.lineTo(width, height / 2);
         ctx.strokeStyle = '#334155';
         ctx.lineWidth = 2;
         ctx.stroke();
         return;
      }

      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = level > 50 ? '#06b6d4' : '#3b82f6'; // Cyan or Blue based on intensity

      // Draw a sine wave that reacts to volume
      const amplitude = Math.max(5, level * 2); 
      const frequency = 0.02;

      for (let x = 0; x < width; x++) {
        const y = height / 2 + Math.sin((x * frequency) + offset) * amplitude * Math.sin(x / width * Math.PI); // Window function
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      offset += 0.2;
      animationId = requestAnimationFrame(draw);
    };

    draw();

    return () => cancelAnimationFrame(animationId);
  }, [isActive, level]);

  return <canvas ref={canvasRef} className="w-full h-24 rounded-lg bg-police-800/50 backdrop-blur-sm border border-police-800" />;
};

export default Visualizer;