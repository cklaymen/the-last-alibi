import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { PublicRoom, PublicRoomsServerEvents } from "@mystery-game/contracts";
import { socketPath, socketUrl } from "../../config.js";

type PublicRoomsSocket = Socket<PublicRoomsServerEvents, Record<string, never>>;

/** Live list of public rooms from the unauthenticated `/rooms` namespace; closed on unmount. */
export function usePublicRooms(): { rooms: PublicRoom[]; connected: boolean } {
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket: PublicRoomsSocket = io(`${socketUrl}/rooms`, { path: socketPath ?? "/socket.io" });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("rooms:list", setRooms);
    return () => {
      socket.close();
    };
  }, []);

  return { rooms, connected };
}
