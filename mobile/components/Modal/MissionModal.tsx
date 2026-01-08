import { ReactNode } from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { ModalWrapper } from './ModalWrapper';
import { Button } from '../Button';

interface MissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Modal for displaying mission details
 */
export function MissionModal({ isOpen, onClose, children }: MissionModalProps) {
  const { height } = useWindowDimensions();

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose}>
      <View
        className="bg-map-blue border border-map-white/50 rounded-lg mx-4 overflow-hidden"
        style={{ maxHeight: height * 0.75, minWidth: 320, maxWidth: 500 }}
      >
        <ScrollView
          className="flex-shrink"
          contentContainerStyle={{ padding: 24 }}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>

        <View className="p-4 pt-2 border-t border-map-white/20">
          <Button onPress={onClose} variant="primary" className="w-full">
            <Text className="text-map-white font-semibold">Close</Text>
          </Button>
        </View>
      </View>
    </ModalWrapper>
  );
}

