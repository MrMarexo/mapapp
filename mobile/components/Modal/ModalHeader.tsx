import { ReactNode } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { X } from "lucide-react-native";

interface ModalHeaderProps {
  /** Leading icon, e.g. <FileText size={24} color="#f2e5d5" /> */
  icon: ReactNode;
  title: string;
  onClose: () => void;
}

/**
 * Shared title row for full-screen modals
 */
export function ModalHeader({ icon, title, onClose }: ModalHeaderProps) {
  return (
    <View className="flex-row items-center justify-between px-4 pt-2 pb-4 border-b border-map-white/20">
      <View className="flex-row items-center gap-2">
        {icon}
        <Text className="text-2xl font-semibold text-white">{title}</Text>
      </View>
      <TouchableOpacity onPress={onClose} hitSlop={8}>
        <X size={24} color="#9ca3af" />
      </TouchableOpacity>
    </View>
  );
}
