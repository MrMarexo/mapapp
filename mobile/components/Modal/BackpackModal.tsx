import { View, Text, TouchableOpacity, ScrollView } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { Package, X } from "lucide-react-native";
import { ModalWrapper } from "./ModalWrapper";
import type { Item } from "@/types";

interface BackpackModalProps {
  isOpen: boolean;
  items: Item[];
  onClose: () => void;
  onUseItem: (item: Item) => void;
}

/**
 * Modal for displaying player's inventory
 */
export function BackpackModal({
  isOpen,
  items,
  onClose,
  onUseItem,
}: BackpackModalProps) {
  const insets = useSafeAreaInsets();

  const usableItems = items.filter((item) => item.usage);
  const permanentItems = items.filter(
    (item) => item.type === "permanent" && !item.usage
  );
  const consumableItems = items.filter(
    (item) => item.type === "consumable" && !item.usage
  );

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} dismissible={true}>
      <SafeAreaView
        className="flex-1 bg-map-blue"
        edges={["bottom"]}
        style={{ flex: 1, backgroundColor: "#031626" }}
      >
        <View
          className="flex-1"
          style={{
            paddingTop: insets.top + 8,
            flex: 1,
            backgroundColor: "#031626",
          }}
        >
          {/* Header */}
          <View className="flex-row items-center justify-between px-4 pt-2 pb-4 border-b border-map-white/20">
            <View className="flex-row items-center gap-2">
              <Package size={24} color="#f2e5d5" />
              <Text className="text-2xl font-semibold text-white">
                Backpack
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={24} color="#9ca3af" />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 16 }}
            showsVerticalScrollIndicator={false}
          >
            {items.length === 0 ? (
              <View className="py-8 items-center">
                <Text className="text-map-white/60 text-center">
                  Your backpack is empty.{"\n"}Complete missions to find items.
                </Text>
              </View>
            ) : (
              <View className="gap-4">
                {/* Usable Items */}
                {usableItems.length > 0 && (
                  <ItemSection
                    title="Usable Items"
                    items={usableItems}
                    onUseItem={onUseItem}
                    showUseButton
                  />
                )}

                {/* Permanent Items */}
                {permanentItems.length > 0 && (
                  <ItemSection title="Permanent Items" items={permanentItems} />
                )}

                {/* Other Items */}
                {consumableItems.length > 0 && (
                  <ItemSection title="Items" items={consumableItems} />
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </SafeAreaView>
    </ModalWrapper>
  );
}

interface ItemSectionProps {
  title: string;
  items: Item[];
  onUseItem?: (item: Item) => void;
  showUseButton?: boolean;
}

function ItemSection({
  title,
  items,
  onUseItem,
  showUseButton,
}: ItemSectionProps) {
  return (
    <View>
      <Text className="text-lg font-semibold text-map-white mb-2">{title}</Text>
      <View className="gap-2">
        {items.map((item) => (
          <View
            key={item.id}
            className="p-4 rounded-lg border border-map-white/30 bg-map-blue/50"
          >
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-1">
                <View className="flex-row items-center gap-2">
                  <Text className="font-semibold text-white">{item.name}</Text>
                  {item.type === "consumable" && (
                    <View className="bg-yellow-900/30 px-2 py-0.5 rounded">
                      <Text className="text-xs text-yellow-400">
                        One-time use
                      </Text>
                    </View>
                  )}
                </View>
                <Text className="text-sm text-map-white/70 mt-1">
                  {item.description}
                </Text>
                {item.usage === "broadenSearch" &&
                  item.usageData?.searchRadiusBonus && (
                    <Text className="text-xs text-blue-300 mt-2">
                      +{item.usageData.searchRadiusBonus}m search radius
                    </Text>
                  )}
                {item.usage === "showClue" && (
                  <Text className="text-xs text-yellow-300 mt-2">
                    Reveals an additional clue
                  </Text>
                )}
              </View>

              {showUseButton && onUseItem && (
                <TouchableOpacity
                  onPress={() => onUseItem(item)}
                  className="px-3 py-1.5 rounded border border-map-green-200 bg-map-green-200/20"
                  activeOpacity={0.7}
                >
                  <Text className="text-sm text-map-green-200">Use</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
