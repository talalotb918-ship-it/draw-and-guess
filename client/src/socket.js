import { io } from "socket.io-client";

// In dev, the client runs on Vite's port (5173) while the game server runs on 3001.
// In production the server serves the built client itself, so same-origin works.
const isDev = import.meta.env.DEV;
const serverUrl = isDev ? `${window.location.protocol}//${window.location.hostname}:3001` : undefined;

export const socket = io(serverUrl, {
  autoConnect: false,
  transports: ["websocket", "polling"],
});
