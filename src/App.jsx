import React, { useState, useEffect, useRef } from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

const GAME_SPEED = 5.0; // Reduced speed further to allow climbing time
const JUMP_FORCE = -12.8; 
const GRAVITY = 0.68; 
const FLOOR_HEIGHT = 100;

// Level Patterns
const PATTERNS = [
  // Simple jumps
  [{ type: 'SPIKE', x: 0 }], 
  [{ type: 'SPIKE', x: 0 }, { type: 'SPIKE', x: 80 }], 
  
  // Platform jumps 
  [{ type: 'BLOCK', x: 0, y: 0 }], 
  [{ type: 'BLOCK', x: 0, y: -50 }], 
  
  // Complex patterns 
  [{ type: 'BLOCK', x: 0, y: 0 }, { type: 'SPIKE', x: 200, y: 0 }], 
  [{ type: 'SPIKE', x: 0 }, { type: 'BLOCK', x: 220, y: -40 }], 
  
  // Staircase (Adjusted gap to 150px to match new slower speed)
  [{ type: 'BLOCK', x: 0, y: 0 }, { type: 'BLOCK', x: 150, y: -50 }, { type: 'BLOCK', x: 300, y: -100 }], 
  
  // High-Low-High (Adjusted gap to 180px)
  [{ type: 'BLOCK', x: 0, y: -50 }, { type: 'BLOCK', x: 180, y: 0 }, { type: 'BLOCK', x: 360, y: -50 }],
];

export default function App() {
  const canvasRef = useRef(null);
  const [gameState, setGameState] = useState('START'); 
  const [score, setScore] = useState(0);
  
  const [highScore, setHighScore] = useState(() => {
    return parseInt(localStorage.getItem('neon-dash-highscore') || '0');
  });
  
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Game Logic Refs
  const player = useRef({ x: 100, y: 300, dy: 0, width: 30, height: 30, grounded: false, onPlatform: false });
  const obstacles = useRef([]);
  const frameRef = useRef(0);
  const lastTimeRef = useRef(0);
  const requestRef = useRef();
  
  // Input State Refs (Tracks if key is HELD down)
  const keysPressed = useRef({}); 

  useEffect(() => {
    localStorage.setItem('neon-dash-highscore', highScore.toString());
  }, [highScore]);

  // --- AUDIO SYNTHESIZER ---
  const playSound = (type) => {
    if (!soundEnabled) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;

    if (type === 'jump') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.1);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start();
      osc.stop(now + 0.1);
    } else if (type === 'crash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.exponentialRampToValueAtTime(10, now + 0.3);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start();
      osc.stop(now + 0.3);
    } else if (type === 'score') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start();
      osc.stop(now + 0.1);
    }
  };

  const resetGame = () => {
    player.current = { x: 100, y: 0, dy: 0, width: 30, height: 30, grounded: false, onPlatform: false };
    const canvas = canvasRef.current;
    if (canvas) {
        player.current.y = canvas.height - FLOOR_HEIGHT - 30;
    }
    obstacles.current = [];
    setScore(0);
    setGameState('PLAYING');
  };

  // Helper to spawn a new pattern
  const spawnPattern = (canvasWidth, floorY) => {
    const pattern = PATTERNS[Math.floor(Math.random() * PATTERNS.length)];
    const baseX = canvasWidth;
    
    pattern.forEach(item => {
      if (item.type === 'SPIKE') {
        obstacles.current.push({
          type: 'SPIKE',
          x: baseX + item.x,
          y: (floorY - 40) + (item.y || 0), 
          width: 30,
          height: 40,
          passed: false
        });
      } else if (item.type === 'BLOCK') {
        obstacles.current.push({
          type: 'BLOCK',
          x: baseX + item.x,
          y: (floorY - 40) + (item.y || 0),
          width: 40,
          height: 40,
          passed: false
        });
      }
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      if (gameState === 'START') {
        player.current.y = canvas.height - FLOOR_HEIGHT - player.current.height;
      }
    };
    window.addEventListener('resize', resize);
    resize();

    // INPUT HANDLING (Tracks holding keys)
    const handleKeyDown = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        keysPressed.current[e.code] = true;
        // Also trigger start if game is waiting
        if (gameState === 'START') resetGame();
      }
    };
    
    const handleKeyUp = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        keysPressed.current[e.code] = false;
      }
    };

    const handleTouchStart = () => {
        keysPressed.current['Touch'] = true;
        if (gameState === 'START') resetGame();
    };

    const handleTouchEnd = () => {
        keysPressed.current['Touch'] = false;
    };
    
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('touchstart', handleTouchStart);
    window.addEventListener('touchend', handleTouchEnd);

    const loop = (timestamp) => {
      requestRef.current = requestAnimationFrame(loop);

      if (!lastTimeRef.current) lastTimeRef.current = timestamp;
      lastTimeRef.current = timestamp;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const floorY = canvas.height - FLOOR_HEIGHT;

      // Background
      ctx.fillStyle = '#0f0f1a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // Moving Grid Effect
      ctx.strokeStyle = '#2a2a40';
      ctx.lineWidth = 1;
      const gridOffset = (frameRef.current * 2) % 50;
      for (let x = -gridOffset; x < canvas.width; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }

      // Draw Floor
      ctx.fillStyle = '#111';
      ctx.fillRect(0, floorY, canvas.width, FLOOR_HEIGHT);
      ctx.strokeStyle = '#00ffcc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(canvas.width, floorY);
      ctx.stroke();

      if (gameState === 'PLAYING') {
        frameRef.current++;

        // --- INPUT CHECK (Every Frame) ---
        // If grounded AND holding space, jump immediately
        const isJumpHeld = keysPressed.current['Space'] || keysPressed.current['ArrowUp'] || keysPressed.current['Touch'];
        
        if (player.current.grounded && isJumpHeld) {
            player.current.dy = JUMP_FORCE;
            player.current.grounded = false;
            player.current.onPlatform = false;
            playSound('jump');
        }

        // 1. Physics Application
        player.current.dy += GRAVITY;
        player.current.y += player.current.dy;
        player.current.grounded = false;

        // Floor Collision
        if (player.current.y + player.current.height >= floorY) {
          player.current.y = floorY - player.current.height;
          player.current.dy = 0;
          player.current.grounded = true;
          player.current.onPlatform = false;
        }

        // 2. Obstacle Spawning
        const lastObs = obstacles.current[obstacles.current.length - 1];
        if (!lastObs || (canvas.width - lastObs.x > 450 + Math.random() * 200)) {
           spawnPattern(canvas.width, floorY);
        }

        // 3. Obstacle Logic
        for (let i = obstacles.current.length - 1; i >= 0; i--) {
          const obs = obstacles.current[i];
          obs.x -= GAME_SPEED;

          if (obs.x + obs.width < 0) {
            obstacles.current.splice(i, 1);
            continue;
          }

          if (!obs.passed && obs.x + obs.width < player.current.x) {
            obs.passed = true;
            if (obs.type === 'SPIKE' || Math.random() > 0.5) { 
                 setScore(s => s + 1);
                 playSound('score');
            }
          }

          // --- COLLISION DETECTION ---
          const p = player.current;
          const hitX = p.x + 6;
          const hitY = p.y + 6;
          const hitW = p.width - 12;
          const hitH = p.height - 12;

          if (
            hitX < obs.x + obs.width &&
            hitX + hitW > obs.x &&
            hitY < obs.y + obs.height &&
            hitY + hitH > obs.y
          ) {
            if (obs.type === 'BLOCK') {
              // Platform Physics:
              const isFalling = p.dy >= 0;
              const feetY = p.y + p.height;
              const landingZone = obs.y + 16; // Tolerance

              if (isFalling && feetY <= landingZone) {
                // Land on block
                p.y = obs.y - p.height;
                p.dy = 0;
                p.grounded = true;
                p.onPlatform = true;
              } else {
                handleCrash();
              }
            } else {
              handleCrash();
            }
          }
        }

        drawPlayer(ctx, player.current, frameRef.current);

        obstacles.current.forEach(obs => {
           if (obs.type === 'BLOCK') {
             ctx.fillStyle = '#0f0f1a';
             ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
             ctx.strokeStyle = '#00ffcc';
             ctx.lineWidth = 2;
             ctx.strokeRect(obs.x, obs.y, obs.width, obs.height);
             
             ctx.fillStyle = '#00ffcc';
             ctx.globalAlpha = 0.2;
             ctx.fillRect(obs.x + 5, obs.y + 5, obs.width - 10, obs.height - 10);
             ctx.globalAlpha = 1.0;
           } else {
             ctx.fillStyle = '#ff3366';
             ctx.beginPath();
             ctx.moveTo(obs.x, obs.y + obs.height);
             ctx.lineTo(obs.x + obs.width / 2, obs.y);
             ctx.lineTo(obs.x + obs.width, obs.y + obs.height);
             ctx.fill();
           }
        });

      } else {
        drawPlayer(ctx, player.current, 0);
      }
    };

    const handleCrash = () => {
        setGameState('GAMEOVER');
        playSound('crash');
        setHighScore(prev => {
            const newHigh = Math.max(prev, score);
            localStorage.setItem('neon-dash-highscore', newHigh.toString());
            return newHigh;
        });
    };

    const drawPlayer = (ctx, p, frame) => {
        ctx.save();
        ctx.translate(p.x + p.width/2, p.y + p.height/2);
        if (!p.grounded) {
            ctx.rotate((frame * 0.15));
        }
        ctx.fillStyle = '#ffcc00';
        ctx.fillRect(-p.width/2, -p.height/2, p.width, p.height);
        
        if (p.grounded || gameState !== 'PLAYING') {
             ctx.fillStyle = '#000';
             ctx.fillRect(-p.width/4, -p.height/4, 6, 6);
             ctx.fillRect(5, -p.height/4, 6, 6);
             ctx.fillRect(-5, 5, 16, 3);
        }

        ctx.shadowColor = '#ffcc00';
        ctx.shadowBlur = 15;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(-p.width/2, -p.height/2, p.width, p.height);
        ctx.restore();
    };

    requestRef.current = requestAnimationFrame(loop);

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [gameState, soundEnabled, score]);

  return (
    <div className="relative w-full h-screen bg-gray-900 overflow-hidden font-mono select-none">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* HUD */}
      <div className="absolute top-0 left-0 w-full p-6 flex justify-between items-start pointer-events-none">
        <div className="text-white">
          <h1 className="text-4xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500">
            NEON DASH
          </h1>
          <p className="text-xl mt-2 font-bold text-cyan-400">SCORE: {score}</p>
        </div>
        
        <div className="flex gap-4 pointer-events-auto">
          <button 
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-3 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 border border-white/20"
          >
            {soundEnabled ? <Volume2 size={24} /> : <VolumeX size={24} />}
          </button>
        </div>
      </div>

      {/* Start Screen */}
      {gameState === 'START' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 backdrop-blur-sm z-20">
          <div className="text-center">
            <button 
              onClick={resetGame}
              className="group relative px-8 py-4 bg-cyan-500 hover:bg-cyan-400 text-black font-black text-2xl uppercase tracking-widest skew-x-[-10deg] transition-all hover:scale-110 shadow-[0_0_30px_rgba(6,182,212,0.5)]"
            >
              <span className="block skew-x-[10deg] flex items-center gap-3">
                <Play fill="black" /> Start Game
              </span>
            </button>
            <p className="text-cyan-300 mt-6 animate-pulse">Press SPACE or TAP to Jump</p>
             <p className="text-sm text-gray-500 mt-8 uppercase tracking-widest">High Score: {highScore}</p>
          </div>
        </div>
      )}

      {/* Game Over Screen */}
      {gameState === 'GAMEOVER' && (
        <div className="absolute inset-0 flex items-center justify-center bg-red-900/90 backdrop-blur-md z-20">
          <div className="text-center animate-bounce-in">
            <h2 className="text-6xl font-black text-white mb-2 drop-shadow-lg">CRASHED!</h2>
            <p className="text-2xl text-red-200 mb-8 font-bold">FINAL SCORE: {score}</p>
            <div className="inline-block bg-black/30 px-6 py-2 rounded-lg mb-8 border border-white/10">
               <p className="text-sm text-yellow-400 uppercase tracking-widest font-bold">Best Score: {highScore}</p>
            </div>
            <br/>
            <button 
              onClick={resetGame}
              className="group relative px-8 py-4 bg-white hover:bg-gray-100 text-red-600 font-black text-2xl uppercase tracking-widest skew-x-[-10deg] transition-all hover:scale-110 shadow-xl"
            >
              <span className="block skew-x-[10deg] flex items-center gap-3">
                <RotateCcw /> Try Again
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}