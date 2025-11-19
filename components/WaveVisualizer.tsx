import React, { useEffect, useRef } from 'react';

interface WaveVisualizerProps {
  isActive: boolean;
  isSpeaking: boolean;
  color?: string;
}

const WaveVisualizer: React.FC<WaveVisualizerProps> = ({ isActive, isSpeaking, color = '#0ea5e9' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let time = 0;

    const animate = () => {
      const width = canvas.width;
      const height = canvas.height;
      
      ctx.clearRect(0, 0, width, height);

      if (!isActive) {
         // Flat line
         ctx.beginPath();
         ctx.moveTo(0, height / 2);
         ctx.lineTo(width, height / 2);
         ctx.strokeStyle = '#cbd5e1'; // slate-300
         ctx.lineWidth = 2;
         ctx.stroke();
         return;
      }

      // Draw wave
      ctx.beginPath();
      const amplitude = isSpeaking ? 30 : 10;
      const frequency = isSpeaking ? 0.1 : 0.05;
      const speed = isSpeaking ? 0.2 : 0.05;
      
      ctx.moveTo(0, height / 2);

      for (let x = 0; x < width; x++) {
        const y = height / 2 + Math.sin(x * frequency + time * speed) * amplitude * Math.sin(x / width * Math.PI);
        ctx.lineTo(x, y);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();

      time += 1;
      animationRef.current = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isActive, isSpeaking, color]);

  return (
    <canvas 
      ref={canvasRef} 
      width={300} 
      height={100} 
      className="w-full h-24 opacity-90"
    />
  );
};

export default WaveVisualizer;
