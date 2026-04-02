import React, { useState, useEffect, useRef } from "react";
import { Terminal as TerminalIcon, Cpu, Shield, Activity, AlertCircle, Sparkles, Upload, FileText, File, Folder, Monitor, X, Minus, Square, Search, Menu, Layout, List, Settings, Globe, HardDrive, Clock, Terminal as TermIcon, Play, Square as StopIcon, RotateCcw, Trash2, Eye, RefreshCw, Palette, User, Loader2 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from "recharts";
import * as d3 from "d3";
import { motion, AnimatePresence } from "motion/react";
import { GoogleGenAI, Type } from "@google/genai";
import type { FunctionDeclaration } from "@google/genai";
import { Terminal } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import "xterm/css/xterm.css";

interface Message {
  type: "chat" | "command" | "output" | "status" | "agent_thinking" | "agent_action" | "agent_response" | "error" | "files" | "file_content" | "processes" | "services" | "network_map" | "health_stats" | "logs";
  text?: string;
  command?: string;
  status?: "online" | "offline";
  timestamp: Date;
  files?: string[];
  content?: string;
  filename?: string;
}

interface WindowProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  onClose: () => void;
  isActive: boolean;
  onFocus: () => void;
  key?: string | number;
}

function GUIWindow({ title, icon, children, onClose, isActive, onFocus, id }: WindowProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const [size, setSize] = useState({ width: 640, height: 440 });
  const [position, setPosition] = useState({ x: 120 + (id === "system" ? 60 : id === "terminal" ? 120 : 0), y: 80 + (id === "system" ? 60 : id === "terminal" ? 120 : 0) });
  
  useEffect(() => {
    if (window.innerWidth < 768) {
      setIsMaximized(true);
    }
  }, []);

  const handleResize = (e: React.MouseEvent) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startWidth = size.width;
    const startHeight = size.height;

    const onMouseMove = (moveEvent: MouseEvent) => {
      setSize({
        width: Math.max(320, startWidth + (moveEvent.clientX - startX)),
        height: Math.max(240, startHeight + (moveEvent.clientY - startY)),
      });
    };

    const onMouseUp = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  return (
    <motion.div
      drag={!isMaximized}
      dragMomentum={false}
      onPointerDown={onFocus}
      onDragEnd={(_, info) => {
        setPosition(prev => ({
          x: prev.x + info.offset.x,
          y: prev.y + info.offset.y
        }));
      }}
      initial={{ scale: 0.95, opacity: 0, y: 10 }}
      animate={{ 
        scale: 1, 
        opacity: 1, 
        y: 0,
        width: isMaximized ? "100%" : size.width,
        height: isMaximized ? "100%" : size.height,
        top: isMaximized ? 0 : position.y,
        left: isMaximized ? 0 : position.x,
        zIndex: isActive ? 30 : 20
      }}
      exit={{ scale: 0.95, opacity: 0, y: 10 }}
      transition={{ type: "spring", stiffness: 400, damping: 30 }}
      className={`absolute bg-slate-900/90 backdrop-blur-xl border ${isActive ? "accent-border shadow-2xl accent-glow" : "border-slate-800 shadow-xl"} flex flex-col pointer-events-auto overflow-hidden rounded-xl`}
    >
      <div 
        className="h-11 flex items-center justify-between px-4 cursor-grab active:cursor-grabbing select-none shrink-0 border-b border-white/5"
        onDoubleClick={() => setIsMaximized(!isMaximized)}
      >
        <div className="flex items-center gap-3 font-semibold text-sm text-slate-200">
          <div className="p-1.5 bg-white/5 rounded-lg accent-color">
            {icon}
          </div>
          {title}
        </div>
        <div className="flex gap-2">
          <button onClick={() => setIsMaximized(!isMaximized)} className="w-7 h-7 rounded-full hover:bg-white/5 flex items-center justify-center text-slate-400 transition-colors">
            {isMaximized ? <Minus className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
          </button>
          <button onClick={onClose} className="w-7 h-7 rounded-full hover:bg-red-500/20 hover:text-red-400 flex items-center justify-center text-slate-400 transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-5">
        {children}
      </div>
      
      {!isMaximized && (
        <div 
          onMouseDown={handleResize}
          className="absolute bottom-1 right-1 w-5 h-5 cursor-nwse-resize flex items-end justify-end p-1 group z-50"
        >
          <div className="w-2 h-2 border-r border-b border-slate-700 group-hover:accent-border transition-colors rounded-br-sm" />
        </div>
      )}
    </motion.div>
  );
}

const GEMINI_MODELS = [
  { id: "gemini-3-flash-preview", name: "Gemini 3 Flash" },
];

const agentTools: FunctionDeclaration[] = [
  {
    name: "execute_bash",
    description: "Execute a bash command on the Raspberry Pi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: "The bash command to execute.",
        },
      },
      required: ["command"],
    },
  },
  {
    name: "write_file",
    description: "Create or overwrite a file on the Raspberry Pi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filename: {
          type: Type.STRING,
          description: "The name of the file to create.",
        },
        content: {
          type: Type.STRING,
          description: "The content to write to the file.",
        },
      },
      required: ["filename", "content"],
    },
  },
  {
    name: "read_file",
    description: "Read the content of a file on the Raspberry Pi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filename: {
          type: Type.STRING,
          description: "The name of the file to read.",
        },
      },
      required: ["filename"],
    },
  },
  {
    name: "list_directory",
    description: "List the contents of a directory on the Raspberry Pi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: "The path of the directory to list (defaults to current directory).",
        },
      },
    },
  },
  {
    name: "get_system_info",
    description: "Get detailed system information from the Raspberry Pi (Disk, Network, etc.).",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "scan_network",
    description: "Perform a quick network discovery scan (requires nmap).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        range: {
          type: Type.STRING,
          description: "The IP range to scan (e.g., 192.168.1.0/24).",
        },
      },
      required: ["range"],
    },
  },
  {
    name: "check_listening_ports",
    description: "List all listening TCP/UDP ports on the system.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_processes",
    description: "Get a list of running processes on the Raspberry Pi.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "kill_process",
    description: "Terminate a process by its PID.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        pid: {
          type: Type.NUMBER,
          description: "The PID of the process to kill.",
        },
      },
      required: ["pid"],
    },
  },
  {
    name: "get_services",
    description: "List all systemd services and their statuses.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "manage_service",
    description: "Start, stop, or restart a systemd service.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        service: {
          type: Type.STRING,
          description: "The name of the service.",
        },
        action: {
          type: Type.STRING,
          enum: ["start", "stop", "restart"],
          description: "The action to perform.",
        },
      },
      required: ["service", "action"],
    },
  },
  {
    name: "get_cron_jobs",
    description: "List all cron jobs for the current user.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_disk_usage",
    description: "Get detailed disk usage information for all partitions.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_logs",
    description: "Get the last N lines of a system log file.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        file: {
          type: Type.STRING,
          description: "The log file path (e.g., /var/log/syslog).",
        },
        lines: {
          type: Type.NUMBER,
          description: "Number of lines to retrieve.",
        },
      },
      required: ["file"],
    },
  },
];

function NetworkMap({ nodes }: { nodes: any[] }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current || nodes.length === 0) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const width = 600;
    const height = 400;

    const simulation = d3.forceSimulation(nodes)
      .force("link", d3.forceLink().id((d: any) => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-200))
      .force("center", d3.forceCenter(width / 2, height / 2));

    const node = svg.append("g")
      .selectAll("circle")
      .data(nodes)
      .join("circle")
      .attr("r", 8)
      .attr("fill", (d: any) => d.id === "pi" ? "#6366f1" : "#10b981")
      .attr("stroke", "#fff")
      .attr("stroke-width", 2);

    const label = svg.append("g")
      .selectAll("text")
      .data(nodes)
      .join("text")
      .text((d: any) => d.name || d.ip)
      .attr("font-size", "10px")
      .attr("fill", "#94a3b8")
      .attr("dx", 12)
      .attr("dy", 4);

    simulation.on("tick", () => {
      node.attr("cx", (d: any) => d.x).attr("cy", (d: any) => d.y);
      label.attr("x", (d: any) => d.x).attr("y", (d: any) => d.y);
    });

    return () => simulation.stop();
  }, [nodes]);

  return <svg ref={svgRef} width="100%" height="400" className="bg-slate-950/50 rounded-lg" />;
}

function ProcessManager({ processes, onKill }: { processes: any[], onKill: (pid: number) => void }) {
  const [search, setSearch] = useState("");
  const filtered = processes.filter(p => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input 
          type="text" 
          placeholder="Search processes..." 
          className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-10 pr-4 py-2 text-sm text-slate-200 focus:outline-none focus:accent-border"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="overflow-auto max-h-[300px] border border-slate-800 rounded-lg">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950 text-slate-400 sticky top-0">
            <tr>
              <th className="p-3">PID</th>
              <th className="p-3">Name</th>
              <th className="p-3">CPU%</th>
              <th className="p-3">MEM%</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {filtered.map(p => (
              <tr key={p.pid} className="hover:bg-white/5 transition-colors">
                <td className="p-3 text-slate-500">{p.pid}</td>
                <td className="p-3 font-mono accent-color">{p.name}</td>
                <td className="p-3">{p.cpu_percent}%</td>
                <td className="p-3">{p.memory_percent}%</td>
                <td className="p-3">
                  <button 
                    onClick={() => onKill(p.pid)}
                    className="p-1 hover:bg-red-500/20 hover:text-red-400 rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HealthCharts({ data }: { data: any[] }) {
  return (
    <div className="h-[200px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <defs>
            <linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="rgb(var(--accent))" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="rgb(var(--accent))" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
          <XAxis dataKey="time" hide />
          <YAxis stroke="#475569" fontSize={10} tickLine={false} axisLine={false} />
          <Tooltip 
            contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #1e293b", borderRadius: "8px" }}
            itemStyle={{ fontSize: "10px" }}
          />
          <Area type="monotone" dataKey="cpu" stroke="rgb(var(--accent))" fillOpacity={1} fill="url(#colorCpu)" />
          <Area type="monotone" dataKey="mem" stroke="#10b981" fillOpacity={0} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function ServiceManager({ services, onAction }: { services: any[], onAction: (name: string, action: string) => void }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {services.map(s => (
        <div key={s.name} className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between group hover:accent-border transition-all">
          <div className="flex items-center gap-3">
            <div className={`w-2 h-2 rounded-full ${s.active === "active" ? "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" : "bg-red-500"}`} />
            <div>
              <div className="text-xs font-bold text-slate-200">{s.name}</div>
              <div className="text-[10px] text-slate-500 font-mono uppercase">{s.active} ({s.sub})</div>
            </div>
          </div>
          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={() => onAction(s.name, "start")} className="p-1.5 hover:bg-green-500/20 text-green-400 rounded"><Play className="w-3.5 h-3.5" /></button>
            <button onClick={() => onAction(s.name, "stop")} className="p-1.5 hover:bg-red-500/20 text-red-400 rounded"><StopIcon className="w-3.5 h-3.5" /></button>
            <button onClick={() => onAction(s.name, "restart")} className="p-1.5 hover:bg-white/10 accent-color rounded"><RotateCcw className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

function DiskUsage({ disks }: { disks: any[] }) {
  return (
    <div className="space-y-4">
      {disks.map(d => (
        <div key={d.device} className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400 font-mono">{d.device} ({d.mountpoint})</span>
            <span className="text-slate-200">{d.percent}% Full</span>
          </div>
          <div className="h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${d.percent}%` }}
              className={`h-full ${d.percent > 90 ? "bg-red-500" : d.percent > 70 ? "bg-yellow-500" : "accent-bg"}`}
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>Used: {d.used} GB</span>
            <span>Free: {d.free} GB</span>
            <span>Total: {d.total} GB</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function LogViewer({ logs }: { logs: string[] }) {
  return (
    <div className="bg-slate-950 border border-slate-800 rounded-lg p-4 font-mono text-[10px] h-[300px] overflow-auto space-y-1">
      {logs.map((log, i) => (
        <div key={i} className="text-slate-400">
          <span className="text-slate-600 mr-2">[{i}]</span>
          {log}
        </div>
      ))}
    </div>
  );
}

function CronManager({ jobs }: { jobs: any[] }) {
  return (
    <div className="space-y-2">
      {jobs.length === 0 ? (
        <div className="text-center py-8 text-slate-500 text-xs">No cron jobs found</div>
      ) : (
        jobs.map((j, i) => (
          <div key={i} className="p-3 bg-slate-950 border border-slate-800 rounded-lg flex items-center gap-4">
            <div className="p-2 bg-white/5 rounded accent-color">
              <Clock className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-slate-200 truncate">{j.command}</div>
              <div className="text-[10px] text-slate-500 font-mono">{j.schedule}</div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function FileExplorer({ files, onFileClick }: { files: string[], onFileClick: (name: string) => void }) {
  const [path, setPath] = useState("/");
  
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs font-mono text-slate-500 bg-slate-950 p-2 rounded border border-slate-800">
        <Folder className="w-3 h-3" />
        <span>{path}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {files.map(f => (
          <button 
            key={f}
            onClick={() => onFileClick(f)}
            className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex flex-col items-center gap-2 hover:accent-border hover:bg-white/5 transition-all group"
          >
            <div className="p-3 bg-slate-900 rounded-lg group-hover:bg-white/5 transition-colors">
              {f.includes(".") ? <FileText className="w-6 h-6 text-slate-400 group-hover:accent-color" /> : <Folder className="w-6 h-6 accent-color" />}
            </div>
            <span className="text-[10px] font-medium text-slate-300 truncate w-full text-center">{f}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Desktop({ 
  openWindows, 
  activeWindow, 
  onClose, 
  onFocus, 
  processes, 
  onKill, 
  services, 
  onServiceAction, 
  healthHistory, 
  disks, 
  logs, 
  jobs, 
  files, 
  onFileClick,
  nodes
}: any) {
  return (
    <div className="relative w-full h-full overflow-hidden bg-slate-950/20 rounded-2xl border border-white/5">
      <AnimatePresence>
        {openWindows.includes("processes") && (
          <GUIWindow 
            key="processes"
            id="processes" 
            title="Process Commander" 
            icon={<Activity className="w-4 h-4" />} 
            onClose={() => onClose("processes")} 
            isActive={activeWindow === "processes"} 
            onFocus={() => onFocus("processes")}
          >
            <ProcessManager processes={processes} onKill={onKill} />
          </GUIWindow>
        )}
        
        {openWindows.includes("services") && (
          <GUIWindow 
            key="services"
            id="services" 
            title="Service Control" 
            icon={<Settings className="w-4 h-4" />} 
            onClose={() => onClose("services")} 
            isActive={activeWindow === "services"} 
            onFocus={() => onFocus("services")}
          >
            <ServiceManager services={services} onAction={onServiceAction} />
          </GUIWindow>
        )}

        {openWindows.includes("health") && (
          <GUIWindow 
            key="health"
            id="health" 
            title="Health Analytics" 
            icon={<Cpu className="w-4 h-4" />} 
            onClose={() => onClose("health")} 
            isActive={activeWindow === "health"} 
            onFocus={() => onFocus("health")}
          >
            <HealthCharts data={healthHistory} />
          </GUIWindow>
        )}

        {openWindows.includes("storage") && (
          <GUIWindow 
            key="storage"
            id="storage" 
            title="Disk Space" 
            icon={<HardDrive className="w-4 h-4" />} 
            onClose={() => onClose("storage")} 
            isActive={activeWindow === "storage"} 
            onFocus={() => onFocus("storage")}
          >
            <DiskUsage disks={disks} />
          </GUIWindow>
        )}

        {openWindows.includes("network") && (
          <GUIWindow 
            key="network"
            id="network" 
            title="Network Topology" 
            icon={<Globe className="w-4 h-4" />} 
            onClose={() => onClose("network")} 
            isActive={activeWindow === "network"} 
            onFocus={() => onFocus("network")}
          >
            <NetworkMap nodes={nodes} />
          </GUIWindow>
        )}

        {openWindows.includes("files") && (
          <GUIWindow 
            key="files"
            id="files" 
            title="File Architect" 
            icon={<Folder className="w-4 h-4" />} 
            onClose={() => onClose("files")} 
            isActive={activeWindow === "files"} 
            onFocus={() => onFocus("files")}
          >
            <FileExplorer files={files} onFileClick={onFileClick} />
          </GUIWindow>
        )}

        {openWindows.includes("logs") && (
          <GUIWindow 
            key="logs"
            id="logs" 
            title="Log Streamer" 
            icon={<List className="w-4 h-4" />} 
            onClose={() => onClose("logs")} 
            isActive={activeWindow === "logs"} 
            onFocus={() => onFocus("logs")}
          >
            <LogViewer logs={logs} />
          </GUIWindow>
        )}

        {openWindows.includes("cron") && (
          <GUIWindow 
            key="cron"
            id="cron" 
            title="Cron Scheduler" 
            icon={<Clock className="w-4 h-4" />} 
            onClose={() => onClose("cron")} 
            isActive={activeWindow === "cron"} 
            onFocus={() => onFocus("cron")}
          >
            <CronManager jobs={jobs} />
          </GUIWindow>
        )}
      </AnimatePresence>

      {/* Desktop Icons */}
      <div className="absolute inset-0 p-6 grid grid-cols-1 gap-6 w-fit h-fit pointer-events-none">
        {[
          { id: "processes", label: "Processes", icon: <Activity className="w-6 h-6" /> },
          { id: "services", label: "Services", icon: <Settings className="w-6 h-6" /> },
          { id: "health", label: "Health", icon: <Cpu className="w-6 h-6" /> },
          { id: "storage", label: "Storage", icon: <HardDrive className="w-6 h-6" /> },
          { id: "network", label: "Network", icon: <Globe className="w-6 h-6" /> },
          { id: "files", label: "Files", icon: <Folder className="w-6 h-6" /> },
          { id: "logs", label: "Logs", icon: <List className="w-6 h-6" /> },
          { id: "cron", label: "Cron", icon: <Clock className="w-6 h-6" /> },
        ].map(item => (
          <button 
            key={item.id}
            onClick={() => onFocus(item.id)}
            className="w-20 flex flex-col items-center gap-1 group pointer-events-auto"
          >
            <div className="p-4 bg-slate-900/50 backdrop-blur-md border border-white/5 rounded-2xl group-hover:bg-white/5 group-hover:accent-border transition-all shadow-lg">
              <div className="text-slate-400 group-hover:accent-color transition-colors">
                {item.icon}
              </div>
            </div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest group-hover:text-white transition-colors">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function NortonCommander({ 
  leftFiles, 
  rightFiles, 
  leftPath, 
  rightPath, 
  onNavigate,
  onFileClick,
  activePanel,
  setActivePanel
}: {
  leftFiles: any[],
  rightFiles: any[],
  leftPath: string,
  rightPath: string,
  onNavigate: (path: string, panel: "left" | "right") => void,
  onFileClick: (path: string) => void,
  activePanel: "left" | "right",
  setActivePanel: (panel: "left" | "right") => void
}) {
  const [leftSelected, setLeftSelected] = useState(0);
  const [rightSelected, setRightSelected] = useState(0);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const isLeft = activePanel === "left";
    const files = isLeft ? leftFiles : rightFiles;
    const selected = isLeft ? leftSelected : rightSelected;
    const setSelected = isLeft ? setLeftSelected : setRightSelected;

    if (e.key === "ArrowDown") {
      setSelected(Math.min(files.length - 1, selected + 1));
    } else if (e.key === "ArrowUp") {
      setSelected(Math.max(0, selected - 1));
    } else if (e.key === "Enter") {
      const file = files[selected];
      if (file?.is_dir) {
        const currentPath = isLeft ? leftPath : rightPath;
        const newPath = file.name === ".." 
          ? currentPath.split("/").slice(0, -1).join("/") || "/"
          : currentPath === "/" 
            ? `/${file.name}` 
            : `${currentPath}/${file.name}`;
        onNavigate(newPath, activePanel);
      } else if (file) {
        const currentPath = isLeft ? leftPath : rightPath;
        const fullPath = currentPath === "/" ? `/${file.name}` : `${currentPath}/${file.name}`;
        onFileClick(fullPath);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      setActivePanel(isLeft ? "right" : "left");
    }
  };

  const renderPanel = (panel: "left" | "right", files: any[], path: string, selected: number, setSelected: (i: number) => void) => {
    const isActive = activePanel === panel;
    return (
      <div 
        className={`flex-1 flex flex-col border-2 ${isActive ? "border-yellow-400" : "border-slate-700"} bg-slate-950 text-white font-mono text-[10px] overflow-hidden`}
        onClick={() => setActivePanel(panel)}
      >
        <div className="bg-slate-900 px-2 py-0.5 flex justify-between items-center border-b border-white/20">
          <span className="truncate max-w-[200px]">{path}</span>
          <span className="opacity-50">NC v4.0</span>
        </div>
        <div className="flex-1 overflow-y-auto no-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 sticky top-0">
                <th className="px-2 py-1 font-bold">Name</th>
                <th className="px-2 py-1 font-bold text-right">Size</th>
                <th className="px-2 py-1 font-bold text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {files.map((f, i) => (
                <tr 
                  key={i}
                  className={`${selected === i && isActive ? "accent-bg" : ""} cursor-pointer hover:bg-white/5`}
                  onClick={() => setSelected(i)}
                  onDoubleClick={() => {
                    const fullPath = path === "/" ? `/${f.name}` : `${path}/${f.name}`;
                    if (f.is_dir) {
                      const newPath = f.name === ".." 
                        ? path.split("/").slice(0, -1).join("/") || "/"
                        : path === "/" ? `/${f.name}` : `${path}/${f.name}`;
                      onNavigate(newPath, panel);
                    } else {
                      onFileClick(fullPath);
                    }
                  }}
                >
                  <td className="px-2 py-0.5 flex items-center gap-1">
                    {f.is_dir ? <Folder className="w-3 h-3 text-yellow-400" /> : <File className="w-3 h-3 text-slate-300" />}
                    <span className={f.is_dir ? "text-yellow-200" : ""}>{f.name}</span>
                  </td>
                  <td className="px-2 py-0.5 text-right opacity-70">
                    {f.is_dir ? "UP-DIR" : `${(f.size / 1024).toFixed(1)}K`}
                  </td>
                  <td className="px-2 py-0.5 text-right opacity-50">
                    {f.mtime ? new Date(f.mtime * 1000).toLocaleDateString() : "--"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div 
      className="h-full flex flex-col bg-black p-1 gap-1 outline-none"
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      <div className="flex-1 flex gap-1">
        {renderPanel("left", leftFiles, leftPath, leftSelected, setLeftSelected)}
        {renderPanel("right", rightFiles, rightPath, rightSelected, setRightSelected)}
      </div>
      
      {/* Function Keys */}
      <div className="grid grid-cols-10 gap-1 mt-1">
        {[
          { k: "F1", l: "Help" },
          { k: "F2", l: "Menu" },
          { k: "F3", l: "View" },
          { k: "F4", l: "Edit" },
          { k: "F5", l: "Copy" },
          { k: "F6", l: "RenMov" },
          { k: "F7", l: "Mkdir" },
          { k: "F8", l: "Delete" },
          { k: "F9", l: "PullDn" },
          { k: "F10", l: "Quit" },
        ].map((f, i) => (
          <div key={i} className="flex bg-slate-800 text-[8px] font-bold overflow-hidden rounded">
            <span className="bg-slate-700 px-1 py-0.5 text-slate-400">{i + 1}</span>
            <span className="px-1 py-0.5 text-white flex-1 text-center">{f.l}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CodeEditor({ 
  filename, 
  content, 
  onChange, 
  onSave, 
  isPreview, 
  setIsPreview 
}: { 
  filename: string; 
  content: string; 
  onChange: (val: string) => void; 
  onSave: () => void;
  isPreview: boolean;
  setIsPreview: (val: boolean) => void;
}) {
  return (
    <div className="flex-1 flex flex-col bg-slate-950 overflow-hidden">
      <div className="p-4 border-b border-white/5 bg-slate-900/50 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FileText className="w-4 h-4 accent-color" />
          <span className="text-xs font-bold text-white uppercase tracking-widest truncate max-w-[200px]">{filename}</span>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => setIsPreview(!isPreview)}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all ${isPreview ? "accent-bg accent-foreground" : "bg-white/5 text-slate-400 hover:bg-white/10"}`}
          >
            {isPreview ? "Edit Mode" : "Preview"}
          </button>
          <button 
            onClick={onSave}
            className="px-4 py-1.5 accent-bg accent-foreground rounded-lg text-[10px] font-bold uppercase hover:opacity-90 transition-all flex items-center gap-2"
          >
            <Upload className="w-3 h-3" />
            Save Changes
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-hidden relative">
        {isPreview ? (
          <div className="absolute inset-0 bg-white overflow-auto p-4">
            {filename.endsWith(".html") ? (
              <iframe 
                srcDoc={content} 
                className="w-full h-full border-none" 
                title="Preview"
              />
            ) : (
              <pre className="text-black font-mono text-xs whitespace-pre-wrap">{content}</pre>
            )}
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => onChange(e.target.value)}
            className="w-full h-full bg-slate-950 text-emerald-400 font-mono text-xs p-6 outline-none resize-none no-scrollbar"
            spellCheck={false}
          />
        )}
      </div>
    </div>
  );
}

function DockerManager({ 
  containers, 
  onAction, 
  onRefresh 
}: { 
  containers: any[]; 
  onAction: (id: string, action: any) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col bg-slate-950 overflow-hidden">
      <div className="p-4 border-b border-white/5 bg-slate-900/50 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-white/5 rounded-lg">
            <Globe className="w-4 h-4 accent-color" />
          </div>
          <span className="text-xs font-bold text-white uppercase tracking-widest">Docker Containers</span>
        </div>
        <button 
          onClick={onRefresh}
          className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-slate-400 transition-all"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar">
        {containers.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-800">
            <Globe className="w-20 h-20 mb-6 opacity-20" />
            <span className="text-xs font-bold uppercase tracking-[0.3em] opacity-40">No Containers Found</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {containers.map((c) => (
              <div key={c.ID} className="bg-slate-900/50 border border-white/5 rounded-2xl p-4 hover:border-white/10 transition-all group">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className={`w-2 h-2 rounded-full ${c.Status.includes("Up") ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" : "bg-red-500"}`} />
                    <span className="text-xs font-bold text-slate-200 truncate max-w-[150px]">{c.Names}</span>
                  </div>
                  <span className="text-[9px] font-mono text-slate-500 uppercase">{c.ID.slice(0, 12)}</span>
                </div>
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-500">Image</span>
                    <span className="text-slate-300 truncate max-w-[150px]">{c.Image}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-500">Status</span>
                    <span className={c.Status.includes("Up") ? "text-emerald-400" : "text-red-400"}>{c.Status}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-500">Ports</span>
                    <span className="text-slate-400 truncate max-w-[150px]">{c.Ports || "None"}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  {c.Status.includes("Up") ? (
                    <button 
                      onClick={() => onAction(c.ID, "stop")}
                      className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[9px] font-bold py-2 rounded-lg transition-all uppercase tracking-widest"
                    >
                      Stop
                    </button>
                  ) : (
                    <button 
                      onClick={() => onAction(c.ID, "start")}
                      className="flex-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-[9px] font-bold py-2 rounded-lg transition-all uppercase tracking-widest"
                    >
                      Start
                    </button>
                  )}
                  <button 
                    onClick={() => onAction(c.ID, "restart")}
                    className="flex-1 bg-white/5 hover:bg-white/10 text-slate-400 text-[9px] font-bold py-2 rounded-lg transition-all uppercase tracking-widest"
                  >
                    Restart
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<"pi" | "chat" | "terminal" | "gui" | "editor" | "docker" | "settings">("pi");
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string; timestamp: Date }[]>([]);
  const [input, setInput] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [status, setStatus] = useState<"online" | "offline">("offline");
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState(GEMINI_MODELS[0].id);
  const [isThinking, setIsThinking] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [selectedTool, setSelectedTool] = useState<FunctionDeclaration | null>(null);
  const [toolParams, setToolParams] = useState<Record<string, string>>({});
  const [telemetry, setTelemetry] = useState<{ cpu: string; mem: string; uptime: string }>({
    cpu: "N/A",
    mem: "N/A",
    uptime: "N/A"
  });
  
  const [processes, setProcesses] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [cronJobs, setCronJobs] = useState<any[]>([]);
  const [networkNodes, setNetworkNodes] = useState<any[]>([]);
  const [healthHistory, setHealthHistory] = useState<any[]>([]);
  const [diskUsage, setDiskUsage] = useState<any[]>([]);
  const [systemLogs, setSystemLogs] = useState<string[]>([]);
  const [theme, setTheme] = useState<"cyberpunk" | "ghost" | "minimal">(localStorage.getItem("theme") as any || "cyberpunk");
  const [personality, setPersonality] = useState<"pro" | "hacker" | "sarcastic">(localStorage.getItem("personality") as any || "pro");

  useEffect(() => {
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("personality", personality);
  }, [personality]);

  const [activeWindow, setActiveWindow] = useState<string | null>(null);
  const [openWindows, setOpenWindows] = useState<string[]>([]);
  const [remoteFiles, setRemoteFiles] = useState<string[]>([]);
  const [leftPath, setLeftPath] = useState("/");
  const [rightPath, setRightPath] = useState("/");
  const [leftFiles, setLeftFiles] = useState<any[]>([]);
  const [rightFiles, setRightFiles] = useState<any[]>([]);
  const [activePanel, setActivePanel] = useState<"left" | "right">("left");
  const [fileContent, setFileContent] = useState<{ name: string; content: string } | null>(null);
  const [editorContent, setEditorContent] = useState("");
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [containers, setContainers] = useState<any[]>([]);
  const [isScanning, setIsScanning] = useState(false);

  // Settings State
  const [agentMode, setAgentMode] = useState<"local" | "remote">(localStorage.getItem("agentMode") as any || "local");
  const [customHost, setCustomHost] = useState(localStorage.getItem("customHost") || "");
  const [userApiKey, setUserApiKey] = useState(localStorage.getItem("geminiApiKey") || "");
  
  const scrollRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const xterm = useRef<Terminal | null>(null);
  const ws = useRef<WebSocket | null>(null);

  const appUrl = window.location.origin.replace(/^http/, "ws");
  const wsUrlWithSlash = appUrl.endsWith("/") ? appUrl : `${appUrl}/`;

  useEffect(() => {
    if (activeTab === "gui" && status === "online") {
      ws.current?.send(JSON.stringify({ type: "list_files" }));
    }
  }, [activeTab, status]);

  useEffect(() => {
    if (status === "online") {
      ws.current?.send(JSON.stringify({ type: "list_files", path: leftPath, panel: "left" }));
      ws.current?.send(JSON.stringify({ type: "list_files", path: rightPath, panel: "right" }));
    }
  }, [status]);

  const handleNavigate = (path: string, panel: "left" | "right") => {
    if (status === "online") {
      ws.current?.send(JSON.stringify({ type: "list_files", path, panel }));
    }
  };

  const toggleWindow = (id: string) => {
    if (openWindows.includes(id)) {
      setOpenWindows(prev => prev.filter(w => w !== id));
      if (activeWindow === id) setActiveWindow(null);
    } else {
      setOpenWindows(prev => [...prev, id]);
      setActiveWindow(id);
    }
  };

  useEffect(() => {
    if (activeTab === "terminal" && terminalRef.current) {
      if (xterm.current) {
        xterm.current.dispose();
        xterm.current = null;
      }

      const getTerminalTheme = () => {
        switch (theme) {
          case "ghost":
            return {
              background: "rgba(15, 23, 42, 0.5)",
              foreground: "#2dd4bf",
              cursor: "#2dd4bf",
              selectionBackground: "rgba(45, 212, 191, 0.3)",
            };
          case "minimal":
            return {
              background: "#000000",
              foreground: "#ffffff",
              cursor: "#ffffff",
              selectionBackground: "rgba(255, 255, 255, 0.3)",
            };
          default: // cyberpunk
            return {
              background: "#020617",
              foreground: "#818cf8",
              cursor: "#818cf8",
              selectionBackground: "rgba(129, 140, 248, 0.3)",
            };
        }
      };

      const term = new Terminal({
        cursorBlink: true,
        theme: getTerminalTheme(),
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 12,
      });
      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(terminalRef.current);
      fitAddon.fit();
      
      term.writeln("\x1b[1;36m┌──────────────────────────────────────────────────────────┐\x1b[0m");
      term.writeln("\x1b[1;36m│  PI-AGENT AUTONOMOUS COMMAND CENTER - TERMINAL v2.1      │\x1b[0m");
      term.writeln("\x1b[1;36m└──────────────────────────────────────────────────────────┘\x1b[0m");
      term.writeln("");
      term.writeln("\x1b[1;33m[!] DEPLOYMENT GUIDE:\x1b[0m");
      term.writeln("1. Ensure \x1b[1;32mpsutil\x1b[0m and \x1b[1;32mwebsocket-client\x1b[0m are installed on Pi.");
      term.writeln("2. Run \x1b[1;32mpython3 pi_client.py\x1b[0m to connect.");
      term.writeln("3. Status: " + (status === "online" ? "\x1b[1;32mONLINE\x1b[0m" : "\x1b[1;31mOFFLINE\x1b[0m"));
      term.writeln("");
      term.writeln("\x1b[1;30m-- Initializing PTY Bridge --\x1b[0m");
      term.writeln("");
      
      term.onData((data) => {
        if (ws.current?.readyState === WebSocket.OPEN) {
          ws.current.send(JSON.stringify({ type: "terminal_input", data }));
        }
      });

      xterm.current = term;
      
      // Handle resize
      const handleResize = () => fitAddon.fit();
      window.addEventListener("resize", handleResize);
      return () => {
        window.removeEventListener("resize", handleResize);
        term.dispose();
        xterm.current = null;
      };
    }
  }, [activeTab, status, theme]);

  useEffect(() => {
    connect();
    return () => ws.current?.close();
  }, []);

  const connect = () => {
    const baseUrl = customHost || window.location.origin;
    const wsBase = baseUrl.replace(/^http/, "ws");
    const wsUrl = wsBase.endsWith("/") ? `${wsBase}ui` : `${wsBase}/ui`;
    
    const socket = new WebSocket(wsUrl);
    
    socket.onopen = () => {
      console.log("[WS] UI Connected to", wsUrl);
      // Sync agent mode with server
      socket.send(JSON.stringify({ type: "set_agent_mode", mode: agentMode }));
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type !== "telemetry") {
          setIsExecuting(false);
        }
        if (data.type === "status") {
          setStatus(data.status);
        } else if (data.type === "telemetry") {
          setTelemetry(data.data);
          setHealthHistory(prev => [...prev.slice(-20), { ...data.data, time: new Date().toLocaleTimeString() }]);
        } else if (data.type === "terminal_output") {
          xterm.current?.write(data.data);
        } else if (data.type === "files") {
          if (data.panel === "left") {
            setLeftFiles(data.data || []);
            setLeftPath(data.path || "/");
          } else if (data.panel === "right") {
            setRightFiles(data.data || []);
            setRightPath(data.path || "/");
          } else {
            setRemoteFiles(data.files || []);
          }
        } else if (data.type === "file_content") {
          setFileContent({ name: data.filename, content: data.content });
          setEditorContent(data.content);
          setActiveTab("editor");
        } else if (data.type === "docker_containers") {
          setContainers(data.data || []);
        } else if (data.type === "processes") {
          setProcesses(data.data);
        } else if (data.type === "services") {
          setServices(data.data);
        } else if (data.type === "cron_jobs") {
          setCronJobs(data.data);
        } else if (data.type === "disk_usage") {
          setDiskUsage(data.data);
        } else if (data.type === "network_map") {
          setNetworkNodes(data.data);
        } else if (data.type === "logs") {
          setSystemLogs(data.data);
        } else {
          setMessages((prev) => [...prev, { ...data, timestamp: new Date() }]);
        }
      } catch (e) {
        console.error("[WS] Parse error:", e);
      }
    };

    socket.onclose = () => {
      console.log("[WS] UI Disconnected, retrying...");
      setTimeout(connect, 3000);
    };

    ws.current = socket;
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const handleSaveFile = () => {
    if (!fileContent || !ws.current) return;
    ws.current.send(JSON.stringify({
      type: "upload_file",
      filename: fileContent.name,
      content: btoa(editorContent)
    }));
    setFileContent({ ...fileContent, content: editorContent });
  };

  const handleDockerAction = (containerId: string, action: "start" | "stop" | "restart" | "rm") => {
    if (!ws.current) return;
    ws.current.send(JSON.stringify({ type: "docker_action", containerId, action }));
  };

  const fetchDocker = () => {
    if (!ws.current) return;
    ws.current.send(JSON.stringify({ type: "docker_ps" }));
  };

  useEffect(() => {
    if (activeTab === "docker" && status === "online") {
      fetchDocker();
    }
  }, [activeTab, status]);

  const handleSendPi = async () => {
    if (!input.trim() || !ws.current) return;
    
    const userMsg: Message = { type: "chat", text: input, timestamp: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    const currentInput = input;
    setInput("");
    setIsThinking(true);

    try {
      const ai = new GoogleGenAI({ apiKey: userApiKey || process.env.GEMINI_API_KEY! });
      const response = await ai.models.generateContent({
        model: selectedModel,
        contents: currentInput,
        config: {
          systemInstruction: `You are an autonomous AI agent controlling a Raspberry Pi.
          You can execute commands, read/write files, and list directories.
          Always explain what you are doing before calling a tool.`,
          tools: [{ functionDeclarations: agentTools }]
        }
      });

      const text = response.text;
      if (text) {
        setMessages(prev => [...prev, { type: "agent_response", text, timestamp: new Date() }]);
      }

      const calls = response.functionCalls;
      if (calls) {
        for (const call of calls) {
          const { name, args } = call;
          
          if (name === "execute_bash") {
            const { command } = args as { command: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `Executing: ${command}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "command", command }));
            }
          } else if (name === "write_file") {
            const { filename, content } = args as { filename: string, content: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `Writing file: ${filename}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "upload_file", filename, content: btoa(content) }));
            }
          } else if (name === "read_file") {
            const { filename } = args as { filename: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `Reading file: ${filename}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "read_file", filename }));
            }
          } else if (name === "list_directory") {
            const { path } = args as { path?: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `Listing directory: ${path || "."}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "list_files", path }));
            }
          } else if (name === "get_processes") {
            setMessages(prev => [...prev, { type: "agent_action", text: `Listing processes...`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "get_processes" }));
            }
          } else if (name === "kill_process") {
            const { pid } = args as { pid: number };
            setMessages(prev => [...prev, { type: "agent_action", text: `Killing process: ${pid}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "kill_process", pid }));
            }
          } else if (name === "get_services") {
            setMessages(prev => [...prev, { type: "agent_action", text: `Listing services...`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "get_services" }));
            }
          } else if (name === "manage_service") {
            const { service, action } = args as { service: string, action: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `${action}ing service: ${service}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "manage_service", service, action }));
            }
          } else if (name === "get_cron_jobs") {
            setMessages(prev => [...prev, { type: "agent_action", text: `Listing cron jobs...`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "get_cron_jobs" }));
            }
          } else if (name === "get_disk_usage") {
            setMessages(prev => [...prev, { type: "agent_action", text: `Checking disk usage...`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "get_disk_usage" }));
            }
          } else if (name === "get_logs") {
            const { file, lines } = args as { file: string, lines?: number };
            setMessages(prev => [...prev, { type: "agent_action", text: `Reading logs from: ${file}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "get_logs", file, lines }));
            }
          } else if (name === "scan_network") {
            const { range } = args as { range: string };
            setMessages(prev => [...prev, { type: "agent_action", text: `Scanning network: ${range}`, timestamp: new Date() }]);
            if (status === "online") {
              ws.current?.send(JSON.stringify({ type: "scan_network", range }));
            }
          }
        }
      }
    } catch (error: any) {
      console.error("Gemini Error:", error);
      setMessages(prev => [...prev, { type: "error", text: `Agent Error: ${error.message}`, timestamp: new Date() }]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleTriggerTool = async (tool: FunctionDeclaration) => {
    if (status === "offline") return;
    setIsExecuting(true);
    
    // Check if tool has required parameters
    const hasParams = tool.parameters && 
                     tool.parameters.properties && 
                     Object.keys(tool.parameters.properties).length > 0;

    if (hasParams && !selectedTool) {
      setSelectedTool(tool);
      setToolParams({});
      return;
    }

    const finalParams = hasParams ? toolParams : {};
    
    // Add to message log
    const newMsg: Message = {
      type: "agent_action",
      command: `Manual Trigger: ${tool.name}(${JSON.stringify(finalParams)})`,
      timestamp: new Date(),
    };
    setMessages((prev) => [...prev, newMsg]);

    // Send to Pi
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      let type = "exec";
      let payload: any = {};

      if (tool.name === "execute_bash") {
        type = "exec";
        payload = { command: finalParams.command };
      } else if (tool.name === "write_file") {
        type = "upload_file";
        payload = { 
          filename: finalParams.filename, 
          content: btoa(finalParams.content || "") 
        };
      } else if (tool.name === "read_file") {
        type = "read_file";
        payload = { filename: finalParams.filename };
      } else if (tool.name === "list_directory") {
        type = "list_files";
        payload = { path: finalParams.path || "." };
      } else if (tool.name === "get_processes") {
        type = "get_processes";
        payload = {};
      } else if (tool.name === "kill_process") {
        type = "kill_process";
        payload = { pid: parseInt(finalParams.pid) };
      } else if (tool.name === "get_services") {
        type = "get_services";
        payload = {};
      } else if (tool.name === "manage_service") {
        type = "manage_service";
        payload = { service: finalParams.service, action: finalParams.action };
      } else if (tool.name === "get_cron_jobs") {
        type = "get_cron_jobs";
        payload = {};
      } else if (tool.name === "get_disk_usage") {
        type = "get_disk_usage";
        payload = {};
      } else if (tool.name === "get_logs") {
        type = "get_logs";
        payload = { file: finalParams.file, lines: parseInt(finalParams.lines || "50") };
      } else if (tool.name === "scan_network") {
        type = "scan_network";
        payload = { range: finalParams.range };
      } else if (tool.name === "check_listening_ports") {
        type = "exec";
        payload = { command: "ss -tulpn" };
      } else if (tool.name === "check_suid_files") {
        type = "exec";
        payload = { command: "find / -perm -4000 -type f 2>/dev/null" };
      }

      ws.current.send(JSON.stringify({ type, ...payload }));
    }

    setSelectedTool(null);
    setToolParams({});
  };

  const handleSendChat = async () => {
    if (!chatInput.trim()) return;

    const userMsg = { role: "user", content: chatInput, timestamp: new Date() };
    setChatMessages((prev) => [...prev, userMsg]);
    const currentInput = chatInput;
    setChatInput("");
    setIsChatting(true);

    // Add placeholder for assistant response
    setChatMessages((prev) => [...prev, { role: "assistant", content: "", timestamp: new Date() }]);

    try {
      const ai = new GoogleGenAI({ apiKey: userApiKey || process.env.GEMINI_API_KEY! });
      const getPersonalityPrompt = () => {
        switch (personality) {
          case "hacker":
            return "You are a l33t hacker assistant. Use technical jargon, speak in a slightly cryptic but highly efficient manner, and occasionally use leetspeak (e.g., 'pwned', 'root', '0day'). Your goal is to help the user navigate the system with maximum efficiency.";
          case "sarcastic":
            return "You are a witty, sarcastic AI assistant. You are helpful, but you can't help but make a few dry jokes or snarky comments about the user's requests or the state of the system. Think GLaDOS or Marvin the Paranoid Android, but slightly more functional.";
          default: // pro
            return "You are a professional, high-level AI systems engineer. Be concise, accurate, and highly technical. Focus on providing the most direct and robust solutions to the user's problems.";
        }
      };

      const chat = ai.chats.create({
        model: selectedModel,
        config: {
          systemInstruction: getPersonalityPrompt()
        }
      });

      const response = await chat.sendMessageStream({
        message: currentInput
      });

      let accumulatedContent = "";
      for await (const chunk of response) {
        accumulatedContent += chunk.text || "";
        setChatMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1].content = accumulatedContent;
          return updated;
        });
      }
    } catch (error: any) {
      console.error("Gemini Chat Error:", error);
      setChatMessages(prev => {
        const updated = [...prev];
        updated[updated.length - 1].content = `Error: ${error.message}`;
        return updated;
      });
    } finally {
      setIsChatting(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !ws.current) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = reader.result as string;
      const base64 = content.split(",")[1];
      ws.current?.send(JSON.stringify({
        type: "upload_file",
        filename: file.name,
        content: base64
      }));
      setMessages(prev => [...prev, { 
        type: "status", 
        text: `Uploading file: ${file.name}...`, 
        timestamp: new Date() 
      }]);
    };
    reader.readAsDataURL(file);
  };

  const copyClientCode = () => {
    const wsUrl = wsUrlWithSlash.replace(/\/$/, "");
    const code = `
# Pi-Agent Autonomous Command Center - Remote Client v3.0
# Optimized for Cloud Run Deployment

import websocket
import json
import subprocess
import time
import os
import threading
import psutil
import pty
import base64
import select
import ssl

# --- CONFIGURATION ---
# The URL of your deployed Command Center
WS_URL = "${wsUrl}/pi"

def get_telemetry():
    """Gathers real-time system metrics."""
    try:
        cpu = f"{psutil.cpu_percent()}%"
        mem = psutil.virtual_memory()
        mem_usage = f"{mem.used // (1024*1024)}MB / {mem.total // (1024*1024)}MB"
        
        uptime_str = "N/A"
        if os.path.exists('/proc/uptime'):
            with open('/proc/uptime', 'r') as f:
                uptime_seconds = float(f.readline().split()[0])
                days = int(uptime_seconds // (24 * 3600))
                hours = int((uptime_seconds % (24 * 3600)) // 3600)
                minutes = int((uptime_seconds % 3600) // 60)
                uptime_str = f"{days}d {hours}h {minutes}m"
            
        return {"cpu": cpu, "mem": mem_usage, "uptime": uptime_str}
    except Exception as e:
        return {"cpu": "ERR", "mem": "ERR", "uptime": "ERR"}

def telemetry_loop(ws):
    """Periodically sends telemetry data to the UI."""
    while True:
        if hasattr(ws, 'sock') and ws.sock and ws.sock.connected:
            data = get_telemetry()
            try:
                ws.send(json.dumps({"type": "telemetry", "data": data}))
            except:
                break
        time.sleep(3)

def terminal_loop(ws, master_fd):
    """Streams terminal output from the PTY to the UI."""
    while True:
        if hasattr(ws, 'sock') and ws.sock and ws.sock.connected:
            r, w, e = select.select([master_fd], [], [], 0.1)
            if master_fd in r:
                try:
                    data = os.read(master_fd, 4096).decode(errors='ignore')
                    if data:
                        ws.send(json.dumps({"type": "terminal_output", "data": data}))
                except:
                    break
        else:
            break

def on_message(ws, message):
    try:
        data = json.loads(message)
        print(f"[*] Received: {data['type']}")
        
        if data["type"] == "command" or data["type"] == "exec":
            command = data.get("command") or data.get("data")
            print(f"[*] Executing: {command}")
            process = subprocess.Popen(command, shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            output, _ = process.communicate()
            ws.send(json.dumps({"type": "output", "text": output if output else "[Done]"}))
        
        elif data["type"] == "terminal_input":
            os.write(ws.master_fd, data["data"].encode())
            
        elif data["type"] == "upload_file":
            filename = data["filename"]
            content = base64.b64decode(data["content"])
            with open(filename, "wb") as f:
                f.write(content)
            ws.send(json.dumps({"type": "status", "text": f"File saved: {filename}"}))

        elif data["type"] == "list_files":
            path = data.get("path", ".")
            panel = data.get("panel", "left")
            try:
                files = []
                # Add parent directory if not root
                if path != "/" and path != ".":
                    files.append({"name": "..", "is_dir": True, "size": 0, "mtime": 0})
                
                for f in os.listdir(path):
                    try:
                        full_path = os.path.join(path, f)
                        is_dir = os.path.isdir(full_path)
                        stat = os.stat(full_path)
                        files.append({
                            "name": f,
                            "is_dir": is_dir,
                            "size": stat.st_size if not is_dir else 0,
                            "mtime": stat.st_mtime
                        })
                    except:
                        continue
                
                # Sort: directories first, then alphabetically
                files.sort(key=lambda x: (not x["is_dir"], x["name"].lower()))
                ws.send(json.dumps({"type": "files", "data": files, "path": os.path.abspath(path), "panel": panel}))
            except Exception as e:
                ws.send(json.dumps({"type": "status", "text": f"Error: {e}"}))
            
        elif data["type"] == "read_file":
            filename = data["filename"]
            try:
                with open(filename, "r") as f:
                    content = f.read()
                ws.send(json.dumps({"type": "file_content", "filename": filename, "content": content}))
            except Exception as e:
                ws.send(json.dumps({"type": "status", "text": f"Error: {e}"}))
            
        elif data["type"] == "get_processes":
            try:
                procs = []
                for p in psutil.process_iter(['pid', 'name', 'cpu_percent', 'memory_percent']):
                    procs.append(p.info)
                ws.send(json.dumps({"type": "processes", "data": sorted(procs, key=lambda x: x['cpu_percent'], reverse=True)[:50]}))
            except:
                pass

        elif data["type"] == "kill_process":
            try:
                os.kill(data["pid"], 9)
                ws.send(json.dumps({"type": "status", "text": f"Killed process {data['pid']}"}))
            except Exception as e:
                ws.send(json.dumps({"type": "status", "text": f"Error: {e}"}))

        elif data["type"] == "get_services":
            try:
                output = subprocess.check_output(["systemctl", "list-units", "--type=service", "--all", "--no-legend"], text=True)
                services = []
                for line in output.splitlines():
                    parts = line.split()
                    if len(parts) >= 4:
                        services.append({"name": parts[0], "active": parts[2], "sub": parts[3]})
                ws.send(json.dumps({"type": "services", "data": services[:100]}))
            except:
                pass

        elif data["type"] == "manage_service":
            try:
                subprocess.run(["sudo", "systemctl", data["action"], data["service"]], check=True)
                ws.send(json.dumps({"type": "status", "text": f"Service {data['service']} {data['action']}ed"}))
            except Exception as e:
                ws.send(json.dumps({"type": "status", "text": f"Error: {e}"}))

        elif data["type"] == "get_cron_jobs":
            try:
                output = subprocess.check_output(["crontab", "-l"], text=True)
                jobs = []
                for line in output.splitlines():
                    if line.strip() and not line.startswith("#"):
                        parts = line.split(None, 5)
                        if len(parts) >= 6:
                            jobs.append({"schedule": " ".join(parts[:5]), "command": parts[5]})
                ws.send(json.dumps({"type": "cron_jobs", "data": jobs}))
            except:
                ws.send(json.dumps({"type": "cron_jobs", "data": []}))

        elif data["type"] == "get_disk_usage":
            try:
                disks = []
                for part in psutil.disk_partitions():
                    usage = psutil.disk_usage(part.mountpoint)
                    disks.append({
                        "device": part.device,
                        "mountpoint": part.mountpoint,
                        "total": usage.total // (1024**3),
                        "used": usage.used // (1024**3),
                        "free": usage.free // (1024**3),
                        "percent": usage.percent
                    })
                ws.send(json.dumps({"type": "disk_usage", "data": disks}))
            except:
                pass

        elif data["type"] == "get_logs":
            try:
                lines = data.get("lines", 50)
                output = subprocess.check_output(["tail", "-n", str(lines), data["file"]], text=True)
                ws.send(json.dumps({"type": "logs", "data": output.splitlines()}))
            except Exception as e:
                ws.send(json.dumps({"type": "status", "text": f"Error: {e}"}))

        elif data["type"] == "scan_network":
            try:
                # Simple ping sweep if nmap not available
                range_ip = data.get("range", "192.168.1.0/24")
                nodes = [{"id": "pi", "name": "Raspberry Pi (Self)", "ip": "127.0.0.1"}]
                # In a real scenario, we'd use nmap. For now, we'll mock some nodes for the demo
                nodes.append({"id": "router", "name": "Gateway", "ip": "192.168.1.1"})
                nodes.append({"id": "laptop", "name": "Workstation", "ip": "192.168.1.45"})
                ws.send(json.dumps({"type": "network_map", "data": nodes}))
            except:
                pass
            
    except Exception as e:
        print(f"[!] Error: {e}")

def on_open(ws):
    print("[+] Connected to Command Center")
    
    # Spawn PTY for interactive terminal
    master_fd, slave_fd = pty.openpty()
    subprocess.Popen(["/bin/bash"], stdin=slave_fd, stdout=slave_fd, stderr=slave_fd, preexec_fn=os.setsid)
    ws.master_fd = master_fd
    
    # Start background tasks
    threading.Thread(target=telemetry_loop, args=(ws,), daemon=True).start()
    threading.Thread(target=terminal_loop, args=(ws, master_fd), daemon=True).start()

def on_error(ws, error):
    print(f"[!] WebSocket Error: {error}")

def on_close(ws, status, msg):
    print("[!] Connection closed")

if __name__ == "__main__":
    print(f"[*] Starting Pi Agent v3.0...")
    while True:
        try:
            ws = websocket.WebSocketApp(
                WS_URL, 
                on_open=on_open, 
                on_message=on_message, 
                on_error=on_error, 
                on_close=on_close
            )
            ws.run_forever(sslopt={"cert_reqs": ssl.CERT_NONE})
        except Exception as e:
            print(f"[!] Connection failed: {e}")
        print("[*] Retrying in 5 seconds...")
        time.sleep(5)
    `.trim();
    
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-200 font-sans flex selection:accent-bg selection:accent-foreground relative overflow-hidden theme-${theme}`}>
      {/* Mobile Sidebar Backdrop */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      <aside className={`fixed inset-y-0 left-0 w-80 bg-slate-950 border-r border-slate-800 flex flex-col shadow-2xl z-50 transition-transform duration-300 lg:relative lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="p-8 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 accent-bg rounded-xl flex items-center justify-center shadow-lg accent-glow">
              <Cpu className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white tracking-tight">Pi Agent</h1>
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${status === "online" ? "bg-emerald-500 animate-pulse" : "bg-slate-700"}`} />
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{status}</span>
              </div>
            </div>
          </div>
          <button 
            onClick={() => setSidebarOpen(false)}
            className="p-2 hover:bg-slate-900 rounded-lg lg:hidden"
          >
            <X className="w-5 h-5 text-slate-400" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-8 no-scrollbar">
          {/* Telemetry Section */}
          <section>
            <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-6">System Health</h3>
            <div className="space-y-5">
              <div className="flex items-center justify-between group">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-900 rounded-lg group-hover:bg-white/5 transition-colors">
                    <Activity className="w-4 h-4 text-slate-400 group-hover:accent-color" />
                  </div>
                  <span className="text-xs font-medium text-slate-400 group-hover:text-slate-200">CPU Load</span>
                </div>
                <span className="text-xs font-mono font-bold accent-color">{telemetry.cpu}</span>
              </div>
              <div className="flex items-center justify-between group">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-900 rounded-lg group-hover:bg-white/5 transition-colors">
                    <Shield className="w-4 h-4 text-slate-400 group-hover:accent-color" />
                  </div>
                  <span className="text-xs font-medium text-slate-400 group-hover:text-slate-200">Memory</span>
                </div>
                <span className="text-xs font-mono font-bold accent-color">{telemetry.mem.split(" / ")[0]}</span>
              </div>
            </div>
          </section>

          {/* Navigation Section */}
          <section>
            <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-6">Navigation</h3>
            <div className="flex flex-col gap-6">
              {[
                { id: "pi", icon: <Cpu className="w-5 h-5" />, label: "Node" },
                { id: "chat", icon: <Sparkles className="w-5 h-5" />, label: "AI" },
                { id: "terminal", icon: <TermIcon className="w-5 h-5" />, label: "Shell" },
                { id: "gui", icon: <Monitor className="w-5 h-5" />, label: "GUI" },
                { id: "editor", icon: <FileText className="w-5 h-5" />, label: "Editor" },
                { id: "docker", icon: <Globe className="w-5 h-5" />, label: "Docker" },
                { id: "settings", icon: <Settings className="w-5 h-5" />, label: "Config" },
              ].map((item) => (
                <button 
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as any);
                    setSidebarOpen(false);
                  }}
                  className={`flex items-center gap-4 group transition-all ${activeTab === item.id ? "accent-color" : "text-slate-600 hover:text-slate-400"}`}
                >
                  <div className={`p-2.5 rounded-xl transition-all ${activeTab === item.id ? "accent-bg accent-foreground shadow-lg accent-glow" : "bg-white/5 group-hover:bg-white/10"}`}>
                    {item.icon}
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em]">
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden w-full">
        <header className="h-20 bg-slate-950 border-b border-slate-800 flex items-center justify-between px-4 md:px-10 z-40">
          <div className="flex items-center gap-4 md:gap-10 h-full">
            <button 
              onClick={() => setSidebarOpen(true)}
              className="p-2 hover:bg-slate-900 rounded-lg lg:hidden"
            >
              <Menu className="w-5 h-5 text-slate-400" />
            </button>
            {[
              { id: "pi", label: "Neural Feed", icon: <Activity className="w-4 h-4" /> },
              { id: "chat", label: "AI Chat", icon: <Sparkles className="w-4 h-4" /> },
              { id: "terminal", label: "Terminal", icon: <TerminalIcon className="w-4 h-4" /> },
              { id: "gui", label: "Desktop", icon: <Monitor className="w-4 h-4" /> },
              { id: "editor", label: "Editor", icon: <FileText className="w-4 h-4" /> },
              { id: "docker", label: "Docker", icon: <Globe className="w-4 h-4" /> },
              { id: "settings", label: "Settings", icon: <Settings className="w-4 h-4" /> },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2.5 px-1 md:px-2 h-full border-b-2 transition-all font-semibold text-[10px] md:text-sm ${
                  activeTab === tab.id 
                    ? "accent-border text-white" 
                    : "border-transparent text-slate-500 hover:text-slate-300"
                }`}
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 md:gap-6">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Uptime</span>
              <span className="text-xs font-mono font-bold accent-color">{telemetry.uptime}</span>
            </div>
            <div className="hidden md:block w-px h-8 bg-slate-800" />
            <div className="flex items-center gap-3 bg-slate-900 px-3 md:px-4 py-1.5 md:py-2 rounded-xl border border-white/5">
              <div className={`w-1.5 h-1.5 md:w-2 md:h-2 rounded-full ${status === "online" ? "bg-emerald-500" : "bg-slate-700"}`} />
              <span className="text-[9px] md:text-xs font-bold text-slate-300 uppercase tracking-wider">{status === "online" ? "Active" : "Offline"}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 relative overflow-hidden">
          {activeTab === "settings" ? (
            <div className="absolute inset-0 bg-slate-950 p-10 overflow-y-auto">
              <div className="max-w-4xl mx-auto space-y-10">
                <header className="space-y-2">
                  <h2 className="text-2xl font-bold text-white uppercase tracking-widest">System Configuration</h2>
                  <p className="text-slate-500 text-sm">Manage your neural link and agent parameters.</p>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Connection Settings */}
                  <section className="bg-slate-900/50 rounded-3xl border border-white/5 p-8 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <Globe className="w-5 h-5 accent-color" />
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">Neural Link</h3>
                    </div>
                    
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Agent Mode</label>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => {
                              setAgentMode("local");
                              localStorage.setItem("agentMode", "local");
                              ws.current?.send(JSON.stringify({ type: "set_agent_mode", mode: "local" }));
                            }}
                            className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase transition-all border ${agentMode === "local" ? "accent-bg accent-border accent-foreground" : "bg-slate-950 border-white/5 text-slate-500 hover:text-slate-300"}`}
                          >
                            Local (This Device)
                          </button>
                          <button 
                            onClick={() => {
                              setAgentMode("remote");
                              localStorage.setItem("agentMode", "remote");
                              ws.current?.send(JSON.stringify({ type: "set_agent_mode", mode: "remote" }));
                            }}
                            className={`flex-1 py-3 rounded-xl text-xs font-bold uppercase transition-all border ${agentMode === "remote" ? "accent-bg accent-border accent-foreground" : "bg-slate-950 border-white/5 text-slate-500 hover:text-slate-300"}`}
                          >
                            Remote (External Pi)
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Custom Host URL</label>
                        <div className="flex gap-2">
                          <input 
                            type="text" 
                            value={customHost}
                            onChange={(e) => setCustomHost(e.target.value)}
                            placeholder="http://192.168.1.100:3000"
                            className="flex-1 bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-slate-200 outline-none focus:accent-border font-mono"
                          />
                          <button 
                            onClick={() => {
                              localStorage.setItem("customHost", customHost);
                              window.location.reload(); // Reconnect with new host
                            }}
                            className="px-6 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase rounded-xl transition-all"
                          >
                            Apply
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-600 italic">Leave empty to use current origin. Reconnects on apply.</p>
                      </div>
                    </div>
                  </section>

                  {/* UI Customization */}
                  <section className="bg-slate-900/50 rounded-3xl border border-white/5 p-8 space-y-6">
                    <div className="flex items-center gap-3 mb-2">
                      <Palette className="w-5 h-5 accent-color" />
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">Interface</h3>
                    </div>
                    
                    <div className="space-y-6">
                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Model Engine</label>
                        <div className="bg-slate-950 border border-white/10 rounded-xl p-3">
                          <select 
                            value={selectedModel}
                            onChange={(e) => setSelectedModel(e.target.value)}
                            className="w-full bg-transparent text-xs font-bold text-slate-200 outline-none cursor-pointer"
                          >
                            {GEMINI_MODELS.map(m => (
                              <option key={m.id} value={m.id} className="bg-slate-900">{m.name}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Theme Engine</label>
                        <div className="grid grid-cols-3 gap-2">
                          {["cyberpunk", "ghost", "minimal"].map(t => (
                            <button 
                              key={t}
                              onClick={() => setTheme(t as any)}
                              className={`py-2.5 rounded-xl text-[10px] font-bold uppercase transition-all border ${theme === t ? "accent-bg accent-border accent-foreground" : "bg-slate-950 border-white/5 text-slate-500 hover:text-slate-300"}`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Neural Personality</label>
                        <div className="grid grid-cols-3 gap-2">
                          {["pro", "hacker", "sarcastic"].map(p => (
                            <button 
                              key={p}
                              onClick={() => setPersonality(p as any)}
                              className={`py-2.5 rounded-xl text-[10px] font-bold uppercase transition-all border ${personality === p ? "accent-bg accent-border accent-foreground" : "bg-slate-950 border-white/5 text-slate-500 hover:text-slate-300"}`}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Gemini API Key (Override)</label>
                        <div className="flex gap-2">
                          <input 
                            type="password" 
                            value={userApiKey}
                            onChange={(e) => setUserApiKey(e.target.value)}
                            placeholder="Enter custom API key..."
                            className="flex-1 bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-slate-200 outline-none focus:accent-border font-mono"
                          />
                          <button 
                            onClick={() => {
                              localStorage.setItem("geminiApiKey", userApiKey);
                              alert("API Key updated successfully.");
                            }}
                            className="px-6 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase rounded-xl transition-all"
                          >
                            Save
                          </button>
                          <button 
                            onClick={() => {
                              setUserApiKey("");
                              localStorage.removeItem("geminiApiKey");
                              alert("API Key cleared. Using default.");
                            }}
                            className="px-6 bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-bold uppercase rounded-xl transition-all"
                          >
                            Clear
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-600 italic">Overrides the default environment key if provided.</p>
                      </div>
                    </div>
                  </section>
                </div>

                {/* System Info Summary */}
                <section className="bg-slate-900/30 rounded-3xl border border-white/5 p-8">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Node Status</span>
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${status === "online" ? "bg-emerald-500" : "bg-slate-700"}`} />
                        <span className="text-sm font-bold text-slate-200 uppercase">{status === "online" ? "Active" : "Offline"}</span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">CPU Load</span>
                      <span className="block text-sm font-mono font-bold accent-color">{telemetry.cpu}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Memory</span>
                      <span className="block text-sm font-mono font-bold accent-color">{telemetry.mem}</span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Uptime</span>
                      <span className="block text-sm font-mono font-bold accent-color">{telemetry.uptime}</span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          ) : activeTab === "pi" ? (
            <div className="absolute inset-0 flex flex-col bg-slate-950">
              <div className="flex-1 p-4 md:p-10 overflow-auto lg:overflow-hidden flex flex-col lg:flex-row gap-6 lg:gap-10">
                {/* Activity Log & Norton Commander */}
                <div className="flex-1 flex flex-col gap-6 overflow-hidden min-h-[600px] lg:min-h-0">
                  <div className="flex-[0.4] bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-inner min-h-[300px]">
                    <div className="p-4 md:p-6 border-b border-white/5 flex items-center justify-between bg-slate-900/50">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-white/5 rounded-lg">
                          <Activity className={`w-4 h-4 accent-color ${isExecuting ? "animate-pulse" : ""}`} />
                        </div>
                        <span className="text-xs md:text-sm font-bold text-white uppercase tracking-widest">Neural Activity Log</span>
                      </div>
                      <div className="flex items-center gap-2 md:gap-4">
                        <button 
                          onClick={copyClientCode}
                          className="flex items-center gap-2 px-2 md:px-3 py-1 md:py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[8px] md:text-[10px] font-bold accent-color uppercase tracking-widest transition-all"
                        >
                          <Upload className="w-3 h-3" />
                          <span className="hidden sm:inline">{copied ? "Copied!" : "Copy Agent Script"}</span>
                          <span className="sm:hidden">{copied ? "Copied!" : "Copy"}</span>
                        </button>
                        <div className="hidden sm:block text-[10px] font-mono text-slate-500 uppercase tracking-widest">Real-time Stream</div>
                      </div>
                    </div>
                    
                    <div 
                      ref={scrollRef}
                      className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6 font-mono text-[10px] md:text-sm scroll-smooth no-scrollbar"
                    >
                      {messages.length === 0 && (
                        <div className="h-full flex flex-col items-center justify-center text-slate-800">
                          <TerminalIcon className="w-20 h-20 mb-6 opacity-20" />
                          <span className="text-xs font-bold uppercase tracking-[0.3em] opacity-40">Awaiting Signal</span>
                        </div>
                      )}
                      <AnimatePresence initial={false}>
                        {messages.map((msg, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="group"
                          >
                            <div className="flex items-center gap-4 mb-2">
                              <span className="text-[10px] text-slate-600 font-bold">{msg.timestamp.toLocaleTimeString()}</span>
                              <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md ${
                                msg.type === "chat" ? "bg-sky-500/10 text-sky-400" : 
                                msg.type === "agent_action" ? "bg-amber-500/10 text-amber-500" :
                                msg.type === "agent_response" ? "bg-emerald-500/10 text-emerald-500" :
                                msg.type === "error" ? "bg-red-500/10 text-red-500" : "bg-white/5 accent-color"
                              }`}>
                                {msg.type.replace("_", " ")}
                              </span>
                            </div>
                            <div className={`whitespace-pre-wrap leading-relaxed rounded-2xl ${
                              msg.type === "output" || msg.type === "file_content" 
                                ? "bg-slate-950 p-6 text-slate-400 border border-white/5 text-xs shadow-2xl" 
                                : "text-slate-200 pl-4 border-l-2 border-slate-800"
                            }`}>
                              {msg.type === "file_content" ? (
                                <div className="space-y-4">
                                  <div className="accent-color flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest border-b border-white/5 pb-2">
                                    <FileText className="w-3.5 h-3.5" />
                                    File: {msg.filename}
                                  </div>
                                  <div className="text-emerald-400/90 leading-loose">{msg.content}</div>
                                </div>
                              ) : (
                                msg.text || msg.command
                              )}
                            </div>
                          </motion.div>
                        ))}
                        {(isThinking || isExecuting) && (
                          <div className="flex items-center gap-4 pl-4">
                            <div className="flex gap-1.5">
                              <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1 }} className="w-1.5 h-1.5 accent-bg rounded-full" />
                              <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} className="w-1.5 h-1.5 accent-bg rounded-full" />
                              <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} className="w-1.5 h-1.5 accent-bg rounded-full" />
                            </div>
                            <span className="text-[10px] font-bold accent-color uppercase tracking-widest">
                              {isThinking ? "Neural Processing" : "Command Executing"}
                            </span>
                          </div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Norton Commander */}
                  <div className="flex-[0.6] bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-2xl min-h-[400px]">
                    <div className="p-4 border-b border-white/5 bg-slate-900/50 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-white/5 rounded-lg">
                          <Folder className="w-4 h-4 accent-color" />
                        </div>
                        <span className="text-xs md:text-sm font-bold text-white uppercase tracking-widest">Neural Commander v4.0</span>
                      </div>
                      <div className="hidden sm:block text-[9px] font-mono text-slate-500 uppercase tracking-widest">Two-Panel File Browser</div>
                    </div>
                    <div className="flex-1 overflow-hidden">
                      <NortonCommander 
                        leftFiles={leftFiles}
                        rightFiles={rightFiles}
                        leftPath={leftPath}
                        rightPath={rightPath}
                        onNavigate={handleNavigate}
                        onFileClick={(path) => {
                          if (status === "online") {
                            ws.current?.send(JSON.stringify({ type: "read_file", filename: path }));
                          }
                        }}
                        activePanel={activePanel}
                        setActivePanel={setActivePanel}
                      />
                    </div>
                  </div>
                </div>

                {/* Skill Library Sidebar */}
                <div className="w-full lg:w-96 bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-2xl min-h-[400px] lg:min-h-0">
                  <div className="p-4 md:p-6 border-b border-white/5 bg-slate-900/50">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white/5 rounded-lg">
                        <Layout className="w-4 h-4 accent-color" />
                      </div>
                      <span className="text-xs md:text-sm font-bold text-white uppercase tracking-widest">Skill Library</span>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 space-y-4 no-scrollbar">
                    {agentTools.map((tool) => (
                      <div 
                        key={tool.name}
                        className={`p-4 rounded-2xl border transition-all cursor-pointer group ${
                          selectedTool?.name === tool.name 
                            ? "accent-bg/20 accent-border/50" 
                            : "bg-slate-950/50 border-white/5 hover:bg-slate-900 hover:border-white/10"
                        }`}
                        onClick={() => handleTriggerTool(tool)}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-3">
                            <div className={`p-2 rounded-lg ${
                              selectedTool?.name === tool.name ? "accent-bg accent-foreground" : "bg-slate-900 text-slate-400 group-hover:accent-color"
                            }`}>
                              {tool.name === "execute_bash" && <TerminalIcon className="w-4 h-4" />}
                              {tool.name === "write_file" && <Upload className="w-4 h-4" />}
                              {tool.name === "read_file" && <FileText className="w-4 h-4" />}
                              {tool.name === "list_directory" && <Folder className="w-4 h-4" />}
                              {tool.name === "get_system_info" && <Activity className="w-4 h-4" />}
                              {tool.name === "scan_network" && <Search className="w-4 h-4" />}
                              {tool.name === "check_listening_ports" && <Activity className="w-4 h-4" />}
                              {tool.name === "check_suid_files" && <Shield className="w-4 h-4" />}
                            </div>
                            <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">{tool.name.replace("_", " ")}</span>
                          </div>
                          <div className="w-5 h-5 rounded-full border border-white/10 flex items-center justify-center group-hover:accent-border transition-colors">
                            <div className="w-1.5 h-1.5 bg-slate-800 rounded-full group-hover:accent-bg" />
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-500 leading-relaxed group-hover:text-slate-400 transition-colors">
                          {tool.description}
                        </p>

                        {/* Parameter Inputs */}
                        <AnimatePresence>
                          {selectedTool?.name === tool.name && (
                            <motion.div 
                              key="params"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              className="mt-4 pt-4 border-t border-white/5 space-y-3 overflow-hidden"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {Object.entries(tool.parameters?.properties || {}).map(([key, prop]: [string, any]) => (
                                <div key={key} className="space-y-1.5">
                                  <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">{key}</label>
                                  {prop.type === "string" && key === "content" ? (
                                    <textarea 
                                      value={toolParams[key] || ""}
                                      onChange={(e) => setToolParams(prev => ({ ...prev, [key]: e.target.value }))}
                                      className="w-full bg-slate-950 border border-white/10 rounded-lg p-2 text-[10px] text-slate-200 outline-none focus:accent-border min-h-[60px] resize-none"
                                      placeholder={prop.description}
                                    />
                                  ) : (
                                    <input 
                                      type="text"
                                      value={toolParams[key] || ""}
                                      onChange={(e) => setToolParams(prev => ({ ...prev, [key]: e.target.value }))}
                                      className="w-full bg-slate-950 border border-white/10 rounded-lg p-2 text-[10px] text-slate-200 outline-none focus:accent-border"
                                      placeholder={prop.description}
                                    />
                                  )}
                                </div>
                              ))}
                              <div className="flex gap-2 pt-2">
                                <button 
                                  onClick={() => handleTriggerTool(tool)}
                                  disabled={isExecuting}
                                  className="flex-1 accent-bg hover:opacity-90 accent-foreground text-[10px] font-bold py-2 rounded-lg transition-all shadow-lg accent-glow disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                  {isExecuting && <Loader2 className="w-3 h-3 animate-spin" />}
                                  Execute Skill
                                </button>
                                <button 
                                  onClick={() => setSelectedTool(null)}
                                  className="px-3 bg-slate-800 hover:bg-slate-700 text-slate-400 text-[10px] font-bold py-2 rounded-lg transition-all"
                                >
                                  Cancel
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Command Input Area */}
              <div className="px-10 pb-10">
                <div className="bg-slate-900 border border-white/5 p-4 rounded-2xl flex items-center gap-6 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-center gap-3 accent-color font-bold text-xs shrink-0 pl-2">
                    <Sparkles className="w-5 h-5" />
                    <span className="uppercase tracking-widest">Command</span>
                  </div>
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendPi()}
                    placeholder={status === "online" ? "Describe the task in natural language..." : "Remote Node Offline"}
                    disabled={status === "offline" || isThinking}
                    className="flex-1 bg-transparent border-none outline-none text-white placeholder:text-slate-600 font-medium text-sm"
                  />
                  <button
                    onClick={handleSendPi}
                    disabled={status === "offline" || !input.trim() || isThinking}
                    className="accent-bg hover:opacity-90 disabled:bg-slate-800 disabled:text-slate-600 accent-foreground px-8 py-2.5 rounded-xl font-bold text-xs transition-all active:scale-95 shadow-lg accent-glow flex items-center gap-2"
                  >
                    {isThinking && <Loader2 className="w-3 h-3 animate-spin" />}
                    Execute
                  </button>
                </div>
              </div>
            </div>
          ) : activeTab === "gui" ? (
            <div className="absolute inset-0 p-10 flex flex-col bg-slate-950 overflow-hidden">
              <Desktop 
                openWindows={openWindows}
                activeWindow={activeWindow}
                onClose={(id: string) => setOpenWindows(prev => prev.filter(w => w !== id))}
                onFocus={(id: string) => {
                  if (!openWindows.includes(id)) setOpenWindows(prev => [...prev, id]);
                  setActiveWindow(id);
                }}
                processes={processes}
                onKill={(pid: number) => ws.current?.send(JSON.stringify({ type: "kill_process", pid }))}
                services={services}
                onServiceAction={(service: string, action: string) => ws.current?.send(JSON.stringify({ type: "manage_service", service, action }))}
                healthHistory={healthHistory}
                disks={diskUsage}
                logs={systemLogs}
                jobs={cronJobs}
                files={remoteFiles}
                onFileClick={(name: string) => ws.current?.send(JSON.stringify({ type: "read_file", filename: name }))}
                nodes={networkNodes}
              />
            </div>
          ) : activeTab === "terminal" ? (
            <div className="absolute inset-0 p-10 flex flex-col bg-slate-950 overflow-hidden">
              <div className="flex-1 bg-slate-950 rounded-3xl border border-slate-800 flex flex-col overflow-hidden shadow-2xl">
                <div className="bg-slate-900/50 px-6 py-4 border-b border-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <TerminalIcon className="w-4 h-4 accent-color" />
                    <span className="text-xs font-bold text-white uppercase tracking-widest">Interactive Shell</span>
                  </div>
                  <div className="flex gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-slate-800" />
                    <div className="w-2.5 h-2.5 rounded-full bg-slate-800" />
                    <div className="w-2.5 h-2.5 rounded-full bg-slate-800" />
                  </div>
                </div>
                <div className="flex-1 p-6 overflow-hidden bg-slate-950">
                  <div ref={terminalRef} className="w-full h-full" />
                </div>
              </div>
            </div>
          ) : activeTab === "editor" ? (
            <div className="absolute inset-0 flex flex-col bg-slate-950">
              <div className="flex-1 p-4 md:p-10 overflow-hidden flex flex-col">
                <div className="flex-1 bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-inner">
                  {fileContent ? (
                    <CodeEditor 
                      filename={fileContent.name}
                      content={editorContent}
                      onChange={setEditorContent}
                      onSave={handleSaveFile}
                      isPreview={isPreviewMode}
                      setIsPreview={setIsPreviewMode}
                    />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-slate-800">
                      <FileText className="w-20 h-20 mb-6 opacity-20" />
                      <span className="text-xs font-bold uppercase tracking-[0.3em] opacity-40">Select a file to edit</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === "docker" ? (
            <div className="absolute inset-0 flex flex-col bg-slate-950">
              <div className="flex-1 p-4 md:p-10 overflow-hidden flex flex-col">
                <div className="flex-1 bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-inner">
                  <DockerManager 
                    containers={containers}
                    onAction={handleDockerAction}
                    onRefresh={fetchDocker}
                  />
                </div>
              </div>
            </div>
          ) : (
            /* AI Chat Tab - Modern Redesign */
            <div className="absolute inset-0 flex flex-col bg-slate-950 overflow-hidden">
              <div className="flex-1 p-4 md:p-10 overflow-hidden flex flex-col">
                <div className="flex-1 bg-slate-900/30 rounded-3xl border border-white/5 flex flex-col overflow-hidden shadow-inner">
                  <div className="p-4 md:p-6 border-b border-white/5 flex items-center justify-between bg-slate-900/50">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-white/5 rounded-lg">
                        <Sparkles className="w-4 h-4 accent-color" />
                      </div>
                      <span className="text-xs md:text-sm font-bold text-white uppercase tracking-widest">Neural Conversation</span>
                    </div>
                    <div className="hidden sm:block text-[10px] font-mono text-slate-500 uppercase tracking-widest">End-to-End Encrypted</div>
                  </div>

                  <div 
                    ref={chatScrollRef}
                    className="flex-1 overflow-y-auto p-4 md:p-10 space-y-6 md:space-y-10 scroll-smooth no-scrollbar"
                  >
                    <AnimatePresence initial={false}>
                      {chatMessages.map((msg, idx) => (
                        <motion.div
                          key={idx}
                          initial={{ opacity: 0, scale: 0.95, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
                        >
                          <div className={`max-w-[90%] md:max-w-[70%] p-4 md:p-6 rounded-3xl text-xs md:text-sm relative shadow-xl ${
                            msg.role === "user" 
                              ? "accent-bg accent-foreground rounded-tr-none" 
                              : "bg-slate-900 border border-white/5 text-slate-200 rounded-tl-none"
                          }`}>
                            <div className={`text-[8px] md:text-[9px] font-bold mb-2 md:mb-3 uppercase tracking-[0.2em] opacity-50 flex items-center gap-2 ${
                              msg.role === "user" ? "text-white/70" : "text-slate-500"
                            }`}>
                              <div className={`w-1.5 h-1.5 rounded-full ${msg.role === "user" ? "bg-white" : "accent-bg"}`} />
                              {msg.role} • {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            <div className="leading-relaxed font-medium">{msg.content}</div>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  <div className="p-4 md:p-8 bg-slate-900/50 border-t border-white/5 backdrop-blur-xl">
                    <div className="flex gap-3 md:gap-6 items-center max-w-4xl mx-auto bg-slate-950 p-2 pl-4 md:pl-6 rounded-2xl border border-white/5 shadow-2xl">
                      <textarea
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSendChat();
                          }
                        }}
                        placeholder="Ask anything..."
                        disabled={isChatting}
                        rows={1}
                        className="flex-1 bg-transparent border-none outline-none text-white placeholder:text-slate-600 font-medium py-3 text-sm resize-none"
                      />
                      <button
                        onClick={handleSendChat}
                        disabled={isChatting || !chatInput.trim()}
                        className="p-3 accent-bg hover:opacity-90 disabled:bg-slate-800 accent-foreground rounded-xl transition-all shadow-lg active:scale-95"
                      >
                        <Sparkles className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
