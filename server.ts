import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import os from "os";
import { exec, spawn } from "child_process";
import si from "systeminformation";
import dotenv from "dotenv";

dotenv.config();

const app = express();

// --- API PROTECTION ---
// Ensure /api/v1 requests never fall through to the frontend
app.use("/api/v1", (req, res, next) => {
  res.setHeader("Content-Type", "application/json");
  next();
});

app.use(express.json());

// HTTP Polling State (Fallback for non-WS agents)
let pendingCommands: any[] = [];
let lastTelemetry: any = null;

// 1. PI API ROUTES (Versioned)
const piRouter = express.Router();

piRouter.get("/health", (req, res) => {
  console.log("[API v1] Health check hit");
  res.status(200).json({ 
    status: "online", 
    message: "API v1 Link Active",
    timestamp: new Date().toISOString()
  });
});

piRouter.post("/telemetry", (req, res) => {
  lastTelemetry = req.body;
  broadcastToUI({ type: "telemetry", data: lastTelemetry });
  res.status(200).json({ status: "ok" });
});

piRouter.get("/poll", (req, res) => {
  const commands = [...pendingCommands];
  pendingCommands = [];
  res.status(200).json({ commands });
});

piRouter.post("/output", (req, res) => {
  broadcastToUI(req.body);
  res.status(200).json({ status: "ok" });
});

piRouter.post("/terminal", (req, res) => {
  broadcastToUI({ type: "terminal_output", data: req.body.data });
  res.status(200).json({ status: "ok" });
});

app.use("/api/v1", piRouter);

const server = createServer(app);
const wss = new WebSocketServer({ noServer: true });
const PORT = 3000;

// Client tracking
let piClient: WebSocket | null = null;
const uiClients = new Set<WebSocket>();

// --- LOCAL AGENT LOGIC ---
let localAgentActive = true; // Default to true if running on Pi

async function getLocalTelemetry() {
  try {
    const cpu = await si.currentLoad();
    const mem = await si.mem();
    const time = si.time();
    
    return {
      cpu: `${Math.round(cpu.currentLoad)}%`,
      mem: `${Math.round(mem.active / (1024 * 1024))}MB / ${Math.round(mem.total / (1024 * 1024))}MB`,
      uptime: `${Math.floor(time.uptime / 86400)}d ${Math.floor((time.uptime % 86400) / 3600)}h ${Math.floor((time.uptime % 3600) / 60)}m`
    };
  } catch (e) {
    return { cpu: "ERR", mem: "ERR", uptime: "ERR" };
  }
}

async function handleLocalCommand(ws: WebSocket, message: any) {
  const { type, command, path: filePath, filename, content, panel } = message;

  if (type === "command" || type === "exec") {
    const cmd = command || message.data;
    if (!cmd || typeof cmd !== "string") {
      ws.send(JSON.stringify({ type: "status", text: "Error: Invalid command format" }));
      return;
    }
    exec(cmd, (error, stdout, stderr) => {
      ws.send(JSON.stringify({ 
        type: "output", 
        text: error ? stderr : (stdout || "[Done]") 
      }));
    });
  } else if (type === "list_files") {
    const p = filePath || ".";
    const targetPanel = panel || "left";
    try {
      const files: any[] = [];
      const absPath = path.resolve(p);
      
      if (absPath !== "/" && absPath !== os.homedir()) {
        files.push({ name: "..", is_dir: true, size: 0, mtime: 0 });
      }

      const dirFiles = fs.readdirSync(absPath);
      for (const f of dirFiles) {
        try {
          const fullPath = path.join(absPath, f);
          const stat = fs.statSync(fullPath);
          files.push({
            name: f,
            is_dir: stat.isDirectory(),
            size: stat.size,
            mtime: stat.mtimeMs / 1000
          });
        } catch (e) {}
      }
      files.sort((a, b) => (b.is_dir ? 1 : 0) - (a.is_dir ? 1 : 0) || a.name.localeCompare(b.name));
      ws.send(JSON.stringify({ type: "files", data: files, path: absPath, panel: targetPanel }));
    } catch (e: any) {
      ws.send(JSON.stringify({ type: "status", text: `Error: ${e.message}` }));
    }
  } else if (type === "read_file") {
    if (!filename || typeof filename !== "string") {
      ws.send(JSON.stringify({ type: "status", text: "Error: No filename provided" }));
      return;
    }
    try {
      const data = fs.readFileSync(filename, "utf8");
      ws.send(JSON.stringify({ type: "file_content", filename, content: data }));
    } catch (e: any) {
      ws.send(JSON.stringify({ type: "status", text: `Error: ${e.message}` }));
    }
  } else if (type === "upload_file") {
    if (!filename || typeof filename !== "string" || content === undefined) {
      ws.send(JSON.stringify({ type: "status", text: "Error: Invalid upload data" }));
      return;
    }
    try {
      const buffer = Buffer.from(content, "base64");
      fs.writeFileSync(filename, buffer);
      ws.send(JSON.stringify({ type: "status", text: `File saved: ${filename}` }));
    } catch (e: any) {
      ws.send(JSON.stringify({ type: "status", text: `Error: ${e.message}` }));
    }
  } else if (type === "docker_ps") {
    exec("docker ps -a --format '{{json .}}'", (error, stdout, stderr) => {
      if (error) {
        ws.send(JSON.stringify({ type: "docker_containers", data: [], error: stderr }));
      } else {
        const containers = stdout.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
        ws.send(JSON.stringify({ type: "docker_containers", data: containers }));
      }
    });
  } else if (type === "docker_action") {
    const { action, containerId } = message;
    if (!["start", "stop", "restart", "rm"].includes(action) || !containerId) {
      ws.send(JSON.stringify({ type: "status", text: "Error: Invalid docker action" }));
      return;
    }
    exec(`docker ${action} ${containerId}`, (error, stdout, stderr) => {
      ws.send(JSON.stringify({ 
        type: "status", 
        text: error ? `Docker Error: ${stderr}` : `Docker ${action} success: ${containerId}` 
      }));
      // Refresh list after action
      exec("docker ps -a --format '{{json .}}'", (err, so) => {
        if (!err) {
          const containers = so.trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
          ws.send(JSON.stringify({ type: "docker_containers", data: containers }));
        }
      });
    });
  }
}

// Telemetry loop for local agent
setInterval(async () => {
  if (localAgentActive && !piClient) {
    const data = await getLocalTelemetry();
    broadcastToUI({ type: "telemetry", data });
  }
}, 3000);

// Heartbeat mechanism
const interval = setInterval(() => {
  wss.clients.forEach((ws: any) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

wss.on("close", () => {
  clearInterval(interval);
});

server.on("upgrade", (request, socket, head) => {
  const url = new URL(request.url || "", `http://${request.headers.host || "localhost"}`);
  const pathname = url.pathname;
  const type = url.searchParams.get("type");

  console.log(`[Upgrade] ${pathname} (type: ${type})`);

  // Match /pi, /pi/, /ui, /ui/ or query params
  const isPi = pathname.startsWith("/pi") || type === "pi";
  const isUI = pathname.startsWith("/ui") || type === "ui";

  if (isPi || isUI) {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", (ws: any, req) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  const url = new URL(req.url || "", `http://${req.headers.host}`);
  const type = url.searchParams.get("type");
  const path = url.pathname;

  const isPiConnection = type === "pi" || path.startsWith("/pi");

  if (isPiConnection) {
    console.log("[WS] Pi connected");
    piClient = ws;
    localAgentActive = false; // Disable local agent if remote connects
    
    ws.on("close", () => {
      console.log("[WS] Pi disconnected");
      piClient = null;
      localAgentActive = true; // Re-enable local agent
      broadcastToUI({ type: "status", status: "online" }); // Still online because local agent takes over
    });

    ws.on("error", (err) => {
      console.error("[WS] Pi Error:", err);
      piClient = null;
      localAgentActive = true;
    });

    broadcastToUI({ type: "status", status: "online" });

    ws.on("message", (data) => {
      try {
        const message = JSON.parse(data.toString());
        broadcastToUI(message);
      } catch (e) {
        console.error("Failed to parse Pi message:", e);
      }
    });
  } else {
    console.log("[WS] UI connected");
    uiClients.add(ws);
    
    // Send initial status
    ws.send(JSON.stringify({ 
      type: "status", 
      status: (piClient || localAgentActive) ? "online" : "offline" 
    }));

    ws.on("close", () => {
      uiClients.delete(ws);
    });

    ws.on("message", async (data) => {
      try {
        const message = JSON.parse(data.toString());
        
        // Handle Local Agent toggle from UI if needed
        if (message.type === "set_agent_mode") {
          localAgentActive = message.mode === "local";
          broadcastToUI({ type: "status", status: "online" });
          return;
        }

        // Forward to Pi if connected via WebSocket
        if (piClient && piClient.readyState === WebSocket.OPEN) {
          piClient.send(JSON.stringify(message));
        } else if (localAgentActive) {
          // Handle locally on the server
          handleLocalCommand(ws, message);
        } else {
          // Add to HTTP polling queue for fallback agents
          pendingCommands.push(message);
        }
      } catch (e) {
        console.error("Failed to parse UI message:", e);
      }
    });
  }
});

function broadcastToUI(message: any) {
  const data = JSON.stringify(message);
  uiClients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[Server] Running on port ${PORT}`);
  });
}

startServer();
