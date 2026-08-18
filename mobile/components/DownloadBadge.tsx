import { View, Text } from "react-native";
import { Check, Download, RefreshCw, AlertCircle } from "lucide-react-native";
import type { DownloadState } from "@/stores/downloadStore";

const LABELS: Record<DownloadState, string | null> = {
  "not-downloaded": null,
  downloading: "Downloading",
  ready: "Downloaded",
  "update-available": "Update available",
  failed: "Download failed",
};

/**
 * The story list's answer to "what can I walk away with?". Renders nothing
 * for a story that was never downloaded - an absent badge is the quietest
 * way to say "not on this phone".
 */
export function DownloadBadge({ state }: { state: DownloadState }) {
  const label = LABELS[state];
  if (!label) return null;

  const icon =
    state === "ready" ? (
      <Check size={12} color="#4ade80" />
    ) : state === "update-available" ? (
      <RefreshCw size={12} color="#facc15" />
    ) : state === "failed" ? (
      <AlertCircle size={12} color="#f87171" />
    ) : (
      <Download size={12} color="#f2e5d5" />
    );

  return (
    <View className="flex-row items-center gap-1">
      {icon}
      <Text className="text-xs text-map-white/70">{label}</Text>
    </View>
  );
}
