/**
 * Camada de Debug para Visualização de Colisões 2D
 * Adicione isso ao SimulationCanvas.tsx para ver colisões em tempo real
 */

import { getCar2DPosition, getPointAtProgress } from '../lib/trafficUtils';
import { detectCollision2D } from './collisionSystem';

/**
 * Desenha a bounding box de um carro
 */
export const drawCarBoundingBox = (
  ctx: CanvasRenderingContext2D,
  car: any,
  lanes: any[],
  color: string = 'rgba(255, 0, 0, 0.3)'
) => {
  const pos = getCar2DPosition(car, lanes);
  const halfLength = car.length / 2;
  const halfWidth = car.width / 2;
  
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(pos.angle);
  
  // Desenhar retângulo da bounding box
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(-halfLength, -halfWidth, car.length, car.width);
  
  // Desenhar linha de direção
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(halfLength, 0);
  ctx.strokeStyle = 'rgba(255, 255, 0, 0.8)';
  ctx.lineWidth = 3;
  ctx.stroke();
  
  ctx.restore();
};

/**
 * Desenha círculo de detecção de proximidade
 */
export const drawProximityCircle = (
  ctx: CanvasRenderingContext2D,
  car: any,
  lanes: any[],
  radius: number,
  color: string = 'rgba(0, 255, 0, 0.1)'
) => {
  const pos = getCar2DPosition(car, lanes);
  
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = color.replace('0.1', '0.5');
  ctx.lineWidth = 1;
  ctx.stroke();
};

/**
 * Desenha linha de conexão entre carros em colisão
 */
export const drawCollisionWarning = (
  ctx: CanvasRenderingContext2D,
  carA: any,
  carB: any,
  lanes: any[],
  distance: number,
  safeDistance: number
) => {
  const posA = getCar2DPosition(carA, lanes);
  const posB = getCar2DPosition(carB, lanes);
  
  // Cor baseada na proximidade
  const proximity = Math.max(0, 1 - distance / safeDistance);
  const red = Math.floor(255 * proximity);
  const green = Math.floor(255 * (1 - proximity));
  
  ctx.beginPath();
  ctx.moveTo(posA.x, posA.y);
  ctx.lineTo(posB.x, posB.y);
  ctx.strokeStyle = `rgba(${red}, ${green}, 0, 0.6)`;
  ctx.lineWidth = 3;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  
  // Texto de distância no meio
  const midX = (posA.x + posB.x) / 2;
  const midY = (posA.y + posB.y) / 2;
  
  ctx.fillStyle = `rgba(${red}, ${green}, 0, 0.9)`;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${distance.toFixed(1)}px`, midX, midY - 5);
};

/**
 * Desenha HUD com informações de debug
 */
export const drawDebugHUD = (
  ctx: CanvasRenderingContext2D,
  car: any,
  collisionState: any,
  lanes: any[]
) => {
  const pos = getCar2DPosition(car, lanes);
  
  // Fundo semi-transparente
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.fillRect(pos.x - 80, pos.y - 60, 160, 50);
  
  // Texto
  ctx.fillStyle = '#fff';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  
  const lines = [
    `ID: ${car.id.substring(0, 8)}`,
    `Speed: ${car.speed.toFixed(1)} px/s`,
    `Target: ${collisionState.targetSpeed.toFixed(1)} px/s`,
    `Brake: ${collisionState.shouldBrake ? 'YES' : 'NO'}`,
  ];
  
  lines.forEach((line, i) => {
    ctx.fillText(line, pos.x - 75, pos.y - 45 + i * 12);
  });
};

/**
 * Desenha trajetória futura do carro
 */
export const drawFuturePath = (
  ctx: CanvasRenderingContext2D,
  car: any,
  lanes: any[],
  seconds: number = 2
) => {
  const pos = getCar2DPosition(car, lanes);
  
  // Calcular pontos futuros
  const points = [];
  const steps = 20;
  
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * seconds;
    const futureX = pos.x + Math.cos(pos.angle) * car.speed * t;
    const futureY = pos.y + Math.sin(pos.angle) * car.speed * t;
    points.push({ x: futureX, y: futureY });
  }
  
  // Desenhar linha pontilhada
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = 'rgba(100, 200, 255, 0.5)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  
  // Ponto final
  const lastPoint = points[points.length - 1];
  ctx.beginPath();
  ctx.arc(lastPoint.x, lastPoint.y, 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(100, 200, 255, 0.7)';
  ctx.fill();
};

/**
 * ADICIONE ISSO AO SEU RENDER LOOP NO SimulationCanvas.tsx
 */
export const renderDebugLayer = (
  ctx: CanvasRenderingContext2D,
  cars: any[],
  lanes: any[],
  updateCarCollisionState: any,
  reservationSystem: any,
  debugMode: boolean = true
) => {
  if (!debugMode) return;
  
  // Para cada carro
  cars.forEach(car => {
    // 1. Calcular estado de colisão
    const collisionState = updateCarCollisionState(
      car, 
      cars, 
      lanes, 
      reservationSystem
    );
    
    // 2. Desenhar bounding box
    const boxColor = collisionState.shouldBrake 
      ? 'rgba(255, 0, 0, 0.5)' 
      : 'rgba(0, 255, 0, 0.3)';
    drawCarBoundingBox(ctx, car, lanes, boxColor);
    
    // 3. Desenhar círculo de proximidade
    const safeDistance = (car.length + 20) / 2 + 8;
    drawProximityCircle(ctx, car, lanes, safeDistance);
    
    // 4. Desenhar trajetória futura
    if (car.speed > 5) {
      drawFuturePath(ctx, car, lanes, 1.5);
    }
    
    // 5. Verificar colisões com outros carros
    cars.forEach(other => {
      if (other.id === car.id) return;
      
      const collision = detectCollision2D(car, other, lanes);
      
      if (collision.distance < collision.safeDistance * 1.5) {
        drawCollisionWarning(
          ctx, 
          car, 
          other, 
          lanes, 
          collision.distance, 
          collision.safeDistance
        );
      }
    });
    
    // 6. Desenhar HUD de debug
    drawDebugHUD(ctx, car, collisionState, lanes);
  });
  
  // 7. Legenda no canto superior direito
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillRect(ctx.canvas.width - 220, 10, 210, 120);
  
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('DEBUG MODE', ctx.canvas.width - 210, 30);
  
  ctx.font = '10px monospace';
  const legend = [
    '🟢 Green Box: Safe',
    '🔴 Red Box: Braking',
    '🔵 Blue Line: Future Path',
    '🟡 Yellow Line: Direction',
    '⚠️  Warning Line: Collision Risk',
  ];
  
  legend.forEach((text, i) => {
    ctx.fillText(text, ctx.canvas.width - 210, 50 + i * 14);
  });
};

/**
 * EXEMPLO DE INTEGRAÇÃO NO SimulationCanvas.tsx
 * 
 * Adicione dentro do render loop, DEPOIS de desenhar os carros:
 * 
 * ```tsx
 * // ... código existente para desenhar background, lanes, cars
 * 
 * // ADICIONE AQUI:
 * if (debugMode) {
 *   renderDebugLayer(
 *     ctx, 
 *     carsRef.current, 
 *     lanesRef.current,
 *     updateCarCollisionState,
 *     reservationSystem,
 *     true
 *   );
 * }
 * 
 * requestAnimationFrame(render);
 * ```
 * 
 * E adicione um estado para controlar o debug:
 * 
 * ```tsx
 * const [debugMode, setDebugMode] = useState(true);
 * 
 * // Tecla D para toggle debug
 * useEffect(() => {
 *   const handleKey = (e: KeyboardEvent) => {
 *     if (e.key === 'd' || e.key === 'D') {
 *       setDebugMode(prev => !prev);
 *     }
 *   };
 *   window.addEventListener('keydown', handleKey);
 *   return () => window.removeEventListener('keydown', handleKey);
 * }, []);
 * ```
 */
