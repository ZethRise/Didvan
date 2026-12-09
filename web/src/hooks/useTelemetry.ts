import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  getBasePath,
  type HostMetricsSnapshot,
  type StreamLogEntry,
  type WsServerEvent,
  type ZurvanMetricsSnapshot,
} from "@/lib/api";

const MAX_HISTORY = 60;
const MAX_LOGS = 250;

export function useTelemetry(enabled: boolean) {
  const [connected, setConnected] = useState(false);
  const [hostHistory, setHostHistory] = useState<HostMetricsSnapshot[]>([]);
  const [zurvanMetrics, setZurvanMetrics] = useState<ZurvanMetricsSnapshot | null>(null);
  const [logs, setLogs] = useState<StreamLogEntry[]>([]);
  const retryRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = `${proto}//${window.location.host}${getBasePath()}/api/v1/ws`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        retryRef.current = 0;
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as WsServerEvent;
          if (parsed.type === "host_metrics") {
            setHostHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), parsed.payload]);
          } else if (parsed.type === "zurvan_metrics") {
            setZurvanMetrics(parsed.payload);
          } else if (parsed.type === "log") {
            setLogs((prev) => [...prev.slice(-(MAX_LOGS - 1)), parsed.payload]);
          } else if (parsed.type === "alert") {
            const { severity, title, message } = parsed.payload;
            if (severity === "critical") toast.error(title, { description: message });
            else if (severity === "warning") toast.warning(title, { description: message });
            else toast.info(title, { description: message });
          }
        } catch {
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!disposed) {
          const delay = Math.min(1000 * 2 ** retryRef.current, 10_000);
          retryRef.current += 1;
          timer = setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [enabled]);

  return {
    connected,
    latestHost: hostHistory[hostHistory.length - 1] ?? null,
    hostHistory,
    zurvanMetrics,
    logs,
    clearLogs: () => setLogs([]),
  };
}
