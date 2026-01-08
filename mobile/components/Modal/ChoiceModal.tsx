import { View, Text, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { ModalWrapper } from './ModalWrapper';
import type { Choice } from '@/types';

interface ChoiceModalProps {
  isOpen: boolean;
  choices: Choice[];
  onChoiceSelect: (choice: Choice) => void;
  title?: string;
}

/**
 * Modal for displaying and selecting mission choices
 */
export function ChoiceModal({
  isOpen,
  choices,
  onChoiceSelect,
  title = 'Choose Your Path',
}: ChoiceModalProps) {
  const { height } = useWindowDimensions();

  if (!isOpen || choices.length === 0) return null;

  return (
    <ModalWrapper isOpen={isOpen}>
      <View
        className="bg-map-blue border border-map-white/50 rounded-lg mx-4 p-6"
        style={{ maxHeight: height * 0.75, minWidth: 320, maxWidth: 450 }}
      >
        {/* Title */}
        <Text className="text-xl font-semibold text-white mb-2">{title}</Text>
        <Text className="text-sm text-map-white/80 mb-4">
          Your choice will determine where the adventure leads next.
        </Text>

        {/* Choices */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          className="flex-shrink"
        >
          <View className="gap-3">
            {choices.map((choice) => (
              <TouchableOpacity
                key={choice.id}
                onPress={() => onChoiceSelect(choice)}
                activeOpacity={0.7}
                className="p-4 rounded-lg border border-map-white/30 bg-map-blue/50 active:border-map-green-200 active:bg-map-blue/70"
              >
                <Text className="font-semibold text-white">{choice.text}</Text>
                {choice.description && (
                  <Text className="mt-2 text-sm text-map-white/70">
                    {choice.description}
                  </Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>
    </ModalWrapper>
  );
}

