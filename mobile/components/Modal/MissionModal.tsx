import { ReactNode } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
  const insets = useSafeAreaInsets();
  
  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose}>
      <SafeAreaView className="flex-1 bg-map-blue" edges={['bottom']}>
        <View className="flex-1" style={{ paddingTop: insets.top + 8 }}>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 24, paddingBottom: 16 }}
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
      </SafeAreaView>
    </ModalWrapper>
  );
}

