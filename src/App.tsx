/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Plus, Trash2, Settings2, Image as ImageIcon, Car as CarIcon, Move, Save, Upload } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Lane, SimulationState, Point } from './types';
import { useTrafficEngine } from './hooks/useTrafficEngine';
import SimulationCanvas from './components/SimulationCanvas';
import { findIntersectionPoints } from './lib/trafficUtils';

export default function App() {
  const [state, setState] = useState<SimulationState>({
    isRunning: false,
    backgroundImg: null,
    carImg: null,
    lanes: [],
    fps: 0,
    carCount: 0,
    safetyLevel: 'max'
  });

  const [mode, setMode] = useState<'view' | 'addLane'>('view');
  const [addingLaneStep, setAddingLaneStep] = useState<null | { points: Point[] }>(null);
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(null);

  const { cars, fps, carCount, reservationSystem } = useTrafficEngine(state.lanes, state.isRunning, state.safetyLevel);

  useEffect(() => {
    setState(prev => ({ ...prev, fps, carCount }));
  }, [fps, carCount]);

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMode('view');
        setAddingLaneStep(null);
      }
      if (e.key === 'Enter' && addingLaneStep && addingLaneStep.points.length >= 2) {
        finishAddingLane();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addingLaneStep]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'bg' | 'car') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setState(prev => ({
        ...prev,
        [type === 'bg' ? 'backgroundImg' : 'carImg']: event.target?.result as string
      }));
    };
    reader.readAsDataURL(file);
  };

  const startAddingLane = () => {
    setMode('addLane');
    setAddingLaneStep({ points: [] });
  };

  const finishAddingLane = () => {
    if (addingLaneStep && addingLaneStep.points.length >= 2) {
      const newLane: Lane = {
        id: Math.random().toString(36).substr(2, 9),
        points: addingLaneStep.points,
        width: 1, // Defaulting to 1 car wide
        speed: 100,
        carsPerSecond: 1,
        direction: 1,
        name: `Lane ${state.lanes.length + 1}`,
        connections: [],
        spawnProgress: 0
      };
      setState(prev => ({ ...prev, lanes: [...prev.lanes, newLane] }));
      setAddingLaneStep(null);
      setMode('view');
    }
  };

  const handleCanvasClick = (x: number, y: number) => {
    if (mode === 'addLane') {
      setAddingLaneStep(prev => {
        if (!prev) return { points: [{ x, y }] };
        return { points: [...prev.points, { x, y }] };
      });
    }
  };

  const updateLane = (id: string, updates: Partial<Lane>) => {
    setState(prev => ({
      ...prev,
      lanes: prev.lanes.map(l => l.id === id ? { ...l, ...updates } : l)
    }));
  };

  const deleteLane = (id: string) => {
    setState(prev => ({
      ...prev,
      lanes: prev.lanes.filter(l => l.id !== id)
    }));
    if (selectedLaneId === id) setSelectedLaneId(null);
  };

  const saveSetup = () => {
    const setupData = {
      lanes: state.lanes,
      backgroundImg: state.backgroundImg,
      carImg: state.carImg
    };
    const blob = new Blob([JSON.stringify(setupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `traffic-setup-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const loadSetup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const setupData = JSON.parse(event.target?.result as string);
        setState(prev => ({
          ...prev,
          lanes: setupData.lanes || [],
          backgroundImg: setupData.backgroundImg || null,
          carImg: setupData.carImg || null
        }));
      } catch (err) {
        console.error("Failed to load setup:", err);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex h-screen bg-slate-50 text-slate-800 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* Sidebar */}
      <aside className="w-80 border-r border-slate-200 flex flex-col bg-white z-20 overflow-hidden shadow-xl">
        <header className="p-6 border-b border-slate-100 flex items-center gap-3">
          <div className="vibrant-gradient w-10 h-10 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
            <Move size={22} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-800 flex items-center">
              FlowGen<span className="text-rose-500 underline decoration-2 underline-offset-4 ml-0.5">2D</span>
            </h1>
            <p className="text-[10px] opacity-40 uppercase tracking-widest font-bold">Sim Engine v1.0</p>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {/* Global Controls */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Assets & Persistence</h2>
            </div>
            
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col items-center justify-center p-3 border border-slate-100 rounded-2xl bg-white hover:bg-slate-50 hover:border-rose-400 transition-all cursor-pointer group shadow-sm">
                <div className="text-rose-500 mb-1 group-hover:scale-110 transition-transform">
                  <ImageIcon size={18} />
                </div>
                <span className="text-[9px] font-bold text-slate-700">MAP_BG</span>
                <input type="file" className="hidden" accept="image/*" onChange={(e) => handleFileUpload(e, 'bg')} />
              </label>
              <label className="flex flex-col items-center justify-center p-3 border border-slate-100 rounded-2xl bg-white hover:bg-slate-50 hover:border-indigo-400 transition-all cursor-pointer group shadow-sm">
                <div className="text-indigo-500 mb-1 group-hover:scale-110 transition-transform">
                  <CarIcon size={18} />
                </div>
                <span className="text-[9px] font-bold text-slate-700">CAR_PNG</span>
                <input type="file" className="hidden" accept="image/png" onChange={(e) => handleFileUpload(e, 'car')} />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
               <button 
                onClick={saveSetup}
                className="flex items-center justify-center gap-2 p-3 bg-white border border-slate-100 rounded-2xl shadow-sm hover:bg-emerald-50 hover:border-emerald-200 text-slate-600 hover:text-emerald-700 transition-all group"
               >
                 <Save size={16} className="group-hover:scale-110 transition-transform" />
                 <span className="text-[10px] font-extrabold uppercase tracking-tight">Save Setup</span>
               </button>
               <label className="flex items-center justify-center gap-2 p-3 bg-white border border-slate-100 rounded-2xl shadow-sm hover:bg-amber-50 hover:border-amber-200 text-slate-600 hover:text-amber-700 transition-all group cursor-pointer">
                 <Upload size={16} className="group-hover:scale-110 transition-transform" />
                 <span className="text-[10px] font-extrabold uppercase tracking-tight">Load Setup</span>
                 <input type="file" className="hidden" accept=".json" onChange={loadSetup} />
               </label>
            </div>
          </section>

          {/* Simulation Status */}
          <section className="space-y-4">
             <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-lg shadow-slate-200">
                <div className="flex items-center justify-between mb-5">
                  <button 
                    onClick={() => setState(prev => ({ ...prev, isRunning: !prev.isRunning }))}
                    className="flex items-center gap-2 px-5 py-2.5 bg-rose-500 text-white font-bold text-xs uppercase rounded-xl hover:bg-rose-600 active:scale-95 transition-all shadow-md shadow-rose-200"
                  >
                    {state.isRunning ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                    {state.isRunning ? 'Pause' : 'Start Engine'}
                  </button>
                  <div className="text-right">
                    <p className="text-[9px] opacity-50 uppercase tracking-widest font-bold">Engine</p>
                    <p className={`text-xs font-mono ${state.isRunning ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {state.isRunning ? '● ACTIVE' : '○ IDLE'}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
                  <div className="bg-white/5 p-2 rounded-lg">
                    <p className="text-[8px] opacity-40 uppercase tracking-widest font-bold mb-1">FPS</p>
                    <p className="text-sm font-mono leading-none">{fps}</p>
                  </div>
                  <div className="bg-white/5 p-2 rounded-lg">
                    <p className="text-[8px] opacity-40 uppercase tracking-widest font-bold mb-1">CARS</p>
                    <p className="text-sm font-mono leading-none">{cars.length}</p>
                  </div>
                </div>

                <div className="mt-5 space-y-2 border-t border-white/10 pt-4">
                   <label className="text-[9px] opacity-40 uppercase tracking-widest font-bold block mb-2">Safety Protocol</label>
                   <div className="flex gap-1.5 p-1 bg-white/5 rounded-xl border border-white/5">
                     {(['min', 'med', 'max'] as const).map((level) => (
                       <button
                         key={level}
                         onClick={() => setState(p => ({ ...p, safetyLevel: level }))}
                         className={`flex-1 py-1 px-1 rounded-lg text-[9px] font-black uppercase transition-all ${
                           state.safetyLevel === level 
                           ? 'bg-rose-500 text-white shadow-lg' 
                           : 'text-slate-400 hover:text-white'
                         }`}
                       >
                         {level}
                       </button>
                     ))}
                   </div>
                </div>
             </div>
          </section>

          {/* Lanes Management */}
          <section className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Traffic Lanes ({state.lanes.length})</h2>
              <button 
                onClick={startAddingLane}
                className={`p-1.5 rounded-lg border transition-all ${mode === 'addLane' ? 'bg-indigo-500 border-indigo-500 text-white shadow-lg shadow-indigo-100' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                title="Add Lane"
              >
                <Plus size={16} />
              </button>
            </div>

            <div className="space-y-3">
              {state.lanes.map(lane => (
                <div 
                  key={lane.id}
                  className={`border transition-all rounded-2xl cursor-pointer ${selectedLaneId === lane.id ? 'bg-white border-indigo-500 ring-4 ring-indigo-50 shadow-xl' : 'bg-white border-slate-100 hover:border-slate-200 shadow-sm'}`}
                  onClick={() => setSelectedLaneId(lane.id)}
                >
                  <div className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm tracking-tight">{lane.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[8px] font-extrabold uppercase tracking-widest ${state.isRunning ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-400'}`}>
                          {state.isRunning ? 'Live' : 'Standby'}
                        </span>
                      </div>
                      <button 
                        onClick={(e) => { e.stopPropagation(); deleteLane(lane.id); }}
                        className="text-slate-300 hover:text-rose-500 transition-colors p-1"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    
                    {selectedLaneId === lane.id && (
                      <motion.div 
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        className="space-y-4 pt-4 border-t border-slate-50"
                      >
                        <div className="space-y-3">
                          <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Flow Direction</label>
                          <div className="flex gap-2">
                            <button 
                              onClick={(e) => { e.stopPropagation(); updateLane(lane.id, { direction: 1 }); }}
                              className={`flex-1 py-1.5 rounded-xl text-[10px] font-bold transition-all border ${
                                lane.direction === 1 
                                ? 'bg-emerald-600 border-emerald-600 text-white shadow-lg shadow-emerald-100' 
                                : 'bg-white border-slate-200 text-slate-400 hover:border-emerald-300'
                              }`}
                            >
                              Forward
                            </button>
                            <button 
                              onClick={(e) => { e.stopPropagation(); updateLane(lane.id, { direction: -1 }); }}
                              className={`flex-1 py-1.5 rounded-xl text-[10px] font-bold transition-all border ${
                                lane.direction === -1 
                                ? 'bg-emerald-600 border-emerald-600 text-white shadow-lg shadow-emerald-100' 
                                : 'bg-white border-slate-200 text-slate-400 hover:border-emerald-300'
                              }`}
                            >
                              Reverse
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="flex justify-between items-center">
                            <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Spawn Rate</label>
                            <span className="text-[10px] font-mono text-indigo-600 font-bold">{lane.carsPerSecond}/s</span>
                          </div>
                          <input 
                            type="range" min="0" max="10" step="0.1" value={lane.carsPerSecond}
                            onChange={(e) => updateLane(lane.id, { carsPerSecond: parseFloat(e.target.value) })}
                            className="w-full"
                          />
                        </div>
                        <div className="space-y-2">
                           <div className="flex justify-between items-center">
                            <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Target Speed</label>
                            <span className="text-[10px] font-mono text-indigo-600 font-bold">{lane.speed}px/s</span>
                          </div>
                          <input 
                            type="range" min="20" max="500" value={lane.speed}
                            onChange={(e) => updateLane(lane.id, { speed: parseInt(e.target.value) })}
                            className="w-full"
                          />
                        </div>
                        <div className="space-y-3">
                          <div className="flex justify-between items-center">
                            <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Parallel Capacity</label>
                            <span className="text-[10px] font-mono text-indigo-600 font-bold">{lane.width} {lane.width === 1 ? 'Car' : 'Cars'}</span>
                          </div>
                          <div className="flex gap-2">
                            {[1, 2, 3, 4].map(num => (
                              <button
                                key={num}
                                onClick={(e) => { e.stopPropagation(); updateLane(lane.id, { width: num }); }}
                                className={`flex-1 py-1.5 rounded-xl text-[10px] font-bold transition-all border ${
                                  lane.width === num 
                                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg shadow-indigo-100' 
                                  : 'bg-white border-slate-200 text-slate-400 hover:border-indigo-300'
                                }`}
                              >
                                {num}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-3 pt-2">
                          <div className="flex justify-between items-center">
                            <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Spawn Point</label>
                            <button 
                              onClick={(e) => { e.stopPropagation(); updateLane(lane.id, { spawnProgress: 0 }); }}
                              className="text-[9px] font-bold text-rose-500 hover:underline"
                            >
                              Reset to Start
                            </button>
                          </div>
                          <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                             <div className="w-10 h-10 rounded-lg vibrant-gradient flex items-center justify-center text-white shrink-0 shadow-sm">
                                <span className="text-[10px] font-bold">%{Math.round(lane.spawnProgress * 100)}</span>
                             </div>
                             <div className="flex-1">
                               <p className="text-[10px] font-bold text-slate-700">Origin Progress</p>
                               <p className="text-[9px] text-slate-400">Cars start life at this path position.</p>
                             </div>
                          </div>
                        </div>
                        <div className="space-y-3 pt-2">
                          <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Lane Overflow / Switching</label>
                          {state.lanes.filter(l => l.id !== lane.id).map(targetLane => {
                            const intersections = findIntersectionPoints(lane.points, targetLane.points, 40);
                            if (intersections.length === 0) return null;

                            return intersections.map((intersection, idx) => {
                              const connectionId = `${targetLane.id}-${idx}`;
                              const existingConn = lane.connections.find(c => c.targetLaneId === targetLane.id && Math.abs(c.atProgress - intersection.atProgress) < 0.05);
                              const probability = existingConn ? Math.round(existingConn.probability * 100) : 0;

                              return (
                                <div key={connectionId} className="bg-slate-50 p-3 rounded-xl space-y-2 border border-slate-100">
                                  <div className="flex justify-between items-center">
                                    <div className="flex flex-col gap-0.5">
                                      <span className="text-[10px] font-medium text-slate-600">Switch to {targetLane.name}</span>
                                      <button 
                                        onClick={(e) => { e.stopPropagation(); updateLane(lane.id, { spawnProgress: intersection.atProgress }); }}
                                        className={`w-fit px-2 py-0.5 rounded-md text-[8px] font-bold transition-all ${
                                          Math.abs(lane.spawnProgress - intersection.atProgress) < 0.01
                                          ? 'bg-indigo-600 text-white'
                                          : 'bg-white border border-slate-200 text-slate-400 hover:border-indigo-300 hover:text-indigo-600'
                                        }`}
                                      >
                                        {Math.abs(lane.spawnProgress - intersection.atProgress) < 0.01 ? 'Primary Spawn Point' : 'Set as Spawn Point'}
                                      </button>
                                    </div>
                                    <span className="text-[10px] font-mono text-indigo-600 font-bold">{probability}%</span>
                                  </div>
                                  <input 
                                    type="range" min="0" max="100" value={probability}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) / 100;
                                      const newConns = [...lane.connections];
                                      const idx_in_conns = newConns.findIndex(c => c.targetLaneId === targetLane.id && Math.abs(c.atProgress - intersection.atProgress) < 0.05);
                                      
                                      if (idx_in_conns > -1) {
                                        if (val === 0) newConns.splice(idx_in_conns, 1);
                                        else newConns[idx_in_conns].probability = val;
                                      } else if (val > 0) {
                                        newConns.push({
                                          targetLaneId: targetLane.id,
                                          probability: val,
                                          atProgress: intersection.atProgress,
                                          targetProgress: intersection.targetProgress
                                        });
                                      }
                                      updateLane(lane.id, { connections: newConns });
                                    }}
                                    className="w-full"
                                  />
                                </div>
                              );
                            });
                          })}
                        </div>
                      </motion.div>
                    )}
                  </div>
                </div>
              ))}
              {state.lanes.length === 0 && (
                <div className="text-center py-10 border-2 border-dashed border-slate-100 rounded-3xl opacity-50 bg-slate-50/50">
                  <p className="text-[10px] uppercase font-extrabold tracking-widest text-slate-400">Vector paths undefined</p>
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="p-6 border-t border-slate-100 bg-white space-y-3">
          <div className="bg-indigo-50 text-indigo-600 p-3 text-[9px] font-bold uppercase tracking-wider rounded-xl leading-relaxed">
            SYSTEM_ADVISORY: Calibrate lane vectors to match map topology for optimal throughput.
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono opacity-30 px-1">
            <span>READY</span>
            <span>Uptime: 01:22:44</span>
          </div>
        </footer>
      </aside>

      {/* Main Display */}
      <main className="flex-1 relative bg-slate-100 overflow-hidden flex items-center justify-center p-12">
        {mode === 'addLane' && (
          <motion.div initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="absolute top-12 left-1/2 -translate-x-1/2 z-30 bg-slate-900/90 text-white px-8 py-4 rounded-3xl shadow-2xl backdrop-blur-xl flex items-center gap-6 border border-white/10 max-w-[90%]">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></div>
              <span className="text-xs uppercase font-bold tracking-widest whitespace-nowrap">
                {addingLaneStep && addingLaneStep.points.length === 0 ? 'Click to set path origin' : `Placing nodes (${addingLaneStep?.points.length || 0})`}
              </span>
            </div>
            
            {(addingLaneStep?.points.length || 0) >= 2 && (
              <button 
                onClick={finishAddingLane} 
                className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all shadow-lg shadow-indigo-500/20"
              >
                Finish Path (Enter)
              </button>
            )}
            
            <button onClick={() => { setMode('view'); setAddingLaneStep(null); }} className="text-[10px] font-bold text-rose-400 hover:text-rose-300 transition-colors uppercase underline underline-offset-4">
              Cancel (Esc)
            </button>
          </motion.div>
        )}

        <SimulationCanvas 
          backgroundImg={state.backgroundImg}
          carImg={state.carImg}
          lanes={state.lanes}
          cars={cars}
          onClick={handleCanvasClick}
          addingLaneStep={addingLaneStep}
          selectedLaneId={selectedLaneId}
          reservationSystem={reservationSystem}
        />

        {/* Global Stats Overlay */}
        <div className="absolute top-12 left-12 p-1 bg-white/80 backdrop-blur-xl rounded-3xl shadow-2xl border border-white flex gap-1 z-10 scale-90 origin-top-left">
           <div className="px-6 py-4 rounded-2xl bg-white shadow-sm border border-slate-50 min-w-[120px]">
              <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest mb-1">Live Cars</p>
              <p className="text-2xl font-black text-rose-500 tracking-tighter">{cars.length}</p>
           </div>
           <div className="px-6 py-4 rounded-2xl bg-white shadow-sm border border-slate-50 min-w-[120px]">
              <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest mb-1">Stability</p>
              <p className="text-2xl font-black text-indigo-600 tracking-tighter">98%</p>
           </div>
        </div>
      </main>
    </div>
  );
}
